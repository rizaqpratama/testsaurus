import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerLease } from './lease.mjs';

function fixture(overrides = {}) {
  const errors = [], transient = [];
  const lease = createWorkerLease({ heartbeat: async () => ({}), onLost: (e) => errors.push(e), onTransient: (e) => transient.push(e), getPhase: () => 'triaging', intervalMs: 100_000, retryMs: 1, ...overrides });
  return { lease, errors, transient };
}
test('transient API outage renews the lease without killing the Codex job', async () => {
  let calls = 0;
  const f = fixture({ heartbeat: async () => { if (++calls < 3) throw Object.assign(new Error('unavailable'), { status: 503 }); return {}; } });
  try { await f.lease.renew(); assert.equal(calls, 3); assert.equal(f.transient.length, 2); assert.equal(f.errors.length, 0); } finally { f.lease.close(); }
});
test('revoked or stale leases stop immediately instead of retrying', async () => {
  const f = fixture({ heartbeat: async () => { throw Object.assign(new Error('stale lease'), { status: 409 }); } });
  try { await assert.rejects(f.lease.renew(), /stale lease/); assert.equal(f.errors.length, 1); assert.equal(f.transient.length, 0); } finally { f.lease.close(); }
});
test('phase and periodic heartbeats cannot overlap', async () => {
  let active = 0, max = 0;
  const f = fixture({ heartbeat: async () => { active++; max = Math.max(max, active); await new Promise(r => setTimeout(r, 5)); active--; } });
  try { await Promise.all([f.lease.renew(), f.lease.renew({ phase: 'investigating' })]); assert.equal(max, 1); } finally { f.lease.close(); }
});
test('a clock jump past the confirmed lease stops before sending a renewal', async () => {
  let time = 0, calls = 0;
  const f = fixture({ now: () => time, leaseMs: 50, heartbeat: async () => { calls++; } });
  time = 60;
  try { await assert.rejects(f.lease.renew(), /expired/); assert.equal(calls, 0); assert.equal(f.errors.length, 1); } finally { f.lease.close(); }
});
test('an outage cannot retry past the last confirmed lease deadline', async () => {
  let time = 0;
  const f = fixture({ now: () => time, leaseMs: 50, heartbeat: async () => { time += 30; throw new Error('offline'); } });
  try { await assert.rejects(f.lease.renew(), /offline/); assert.equal(f.errors.length, 1); } finally { f.lease.close(); }
});
test('a late heartbeat error after completion cannot cancel the next job', async () => {
  let reject;
  const f = fixture({ heartbeat: () => new Promise((_, r) => { reject = r; }) });
  const pending = f.lease.renew(); await new Promise(r => setTimeout(r, 1)); f.lease.close(); reject(new Error('finished'));
  await pending; assert.equal(f.errors.length, 0);
});
