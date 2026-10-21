import { test } from "node:test";
import assert from "node:assert/strict";
import { runBuildInvestigation, parseCaseTriages } from "./build-runner.mjs";
import { prepareEvidence } from './evidence.mjs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
function fixture(count) {
  const batches = [];
  for (let offset = 0; offset < count; offset += 5)
    batches.push({
      index: batches.length,
      itemIds: Array.from(
        { length: Math.min(5, count - offset) },
        (_, i) => offset + i + 1,
      ),
      findings: [],
      outcomes: [],
      repaired: false,
    });
  return { revision: 0, batches };
}
function adapters(initial) {
  let saved = structuredClone(initial);
  const calls = { diagnose: [], prepare: [], prepareBatchSizes: [], finish: 0, restore: [] };
  return {
    calls,
    get saved() {
      return saved;
    },
    options: {
      state: saved,
      patch: null,
      canRepair: (t) => t.cause === "automation_defect",
      assertBudget() {},
      async load(index) {
        return { index };
      },
      async diagnose(batch) {
        calls.diagnose.push(batch.itemIds);
        return {
          findings: batch.itemIds.map((itemId) => ({
            itemId,
            triage: { cause: itemId % 2 ? "automation_defect" : "environment" },
          })),
        };
      },
      async prepare(batch, input, eligible) {
        calls.prepare.push(eligible.map((e) => e.itemId));
        calls.prepareBatchSizes.push(batch.itemIds.length);
        return {
          outcomes: eligible.map((e) => ({
            itemId: e.itemId,
            status: "prepared",
            summary: "Actual selector edit",
          })),
          patchDiff: `cumulative-through-${batch.index}`,
        };
      },
      async restore(patch) {
        calls.restore.push(patch);
      },
      async checkpoint(body) {
        assert.equal(body.revision, saved.revision);
        const batch = saved.batches[body.batchIndex];
        if (body.stage === "triage") {
          batch.findings = body.findings;
          batch.repaired = !batch.findings.some(
            (e) => e.triage.cause === "automation_defect",
          );
        } else {
          batch.repaired = true;
          batch.outcomes = body.outcomes;
        }
        saved = { ...saved, revision: saved.revision + 1 };
        return { buildState: structuredClone(saved) };
      },
      async finish() {
        calls.finish++;
      },
    },
  };
}
for (const count of [18, 45])
  test(`${count} failures use one finish and bounded internal batches with independent causes`, async () => {
    const f = adapters(fixture(count));
    await runBuildInvestigation(f.options);
    assert.equal(f.calls.finish, 1);
    assert.equal(f.calls.diagnose.flat().length, count);
    assert.deepEqual(
      f.calls.diagnose.map((c) => c.length),
      count === 18 ? [5, 5, 5, 3] : [5, 5, 5, 5, 5, 5, 5, 5, 5],
    );
    assert(f.calls.prepare.flat().every((id) => id % 2));
    assert.equal(f.calls.prepare.flat().length, Math.ceil(count / 2));
    assert.deepEqual(f.calls.prepareBatchSizes, f.calls.diagnose.map((ids) => ids.length));
  });
test('initial review diagnoses every failure but never invokes code preparation or patch restoration', async () => {
  const f = adapters({ ...fixture(45), stage: 'review' });
  await runBuildInvestigation(f.options);
  assert.equal(f.calls.diagnose.flat().length, 45);
  assert.deepEqual(f.calls.prepare, []);
  assert.deepEqual(f.calls.restore, []);
  assert.equal(f.calls.finish, 1);
});
test('45-case review prepares real filesystem evidence for each batch without stale attachments', async () => {
  const candidate = await mkdtemp(join(tmpdir(), 'repair-batch-evidence-'));
  try {
    const f = adapters({ ...fixture(45), stage: 'review' });
    const diagnose = f.options.diagnose;
    f.options.diagnose = async (batch, input) => {
      const bytes = Buffer.from(`image for group ${batch.index}`);
      const evidence = { attachments: [{ id: batch.index + 1, itemId: batch.itemIds[0],
        name: 'failure.png', mimeType: 'image/png', encoding: 'base64', content: bytes.toString('base64') },
      { id: batch.index + 100, itemId: batch.itemIds[0], name: 'log.txt', mimeType: 'text/plain',
        encoding: 'utf8', content: 'private-test-value' }] };
      const paths = await prepareEvidence(candidate, evidence, (value) => value.replace('private-test-value', '[REDACTED]'));
      assert.deepEqual(await readFile(paths[0]), bytes);
      assert.deepEqual(await readdir(join(candidate, '.repair-evidence')), [`attachment-${batch.index + 1}.png`]);
      assert.equal(evidence.attachments[0].content, '[REDACTED]');
      assert.deepEqual(evidence.imageAttachments.map(({ itemId }) => itemId), [batch.itemIds[0]]);
      return diagnose(batch, input);
    };
    await runBuildInvestigation(f.options);
    assert.deepEqual(f.calls.diagnose.map((ids) => ids.length), [5, 5, 5, 5, 5, 5, 5, 5, 5]);
    assert.equal(f.calls.finish, 1);
    assert.deepEqual(f.calls.prepare, []);
    // An empty later batch must also remove the previous screenshots.
    assert.deepEqual(await prepareEvidence(candidate, { attachments: [] }, String), []);
    assert.deepEqual(await readdir(join(candidate, '.repair-evidence')), []);
  } finally { await rm(candidate, { recursive: true, force: true }); }
});
test('the requested repair pass prepares only newly authorized automation cases', async () => {
  const f = adapters({ ...fixture(2), stage: 'repair' });
  await runBuildInvestigation(f.options);
  assert.deepEqual(f.calls.prepare, [[1]]);
  assert.deepEqual(f.calls.prepareBatchSizes, [2]);
  assert.equal(f.calls.finish, 1);
});
test("resumes persisted findings/repairs without replaying completed work", async () => {
  const f = adapters(fixture(15));
  const original = f.options.checkpoint;
  let delivered = 0;
  f.options.checkpoint = async (body) => {
    const result = await original(body);
    // Three triage checkpoints precede repair; lose the first repair response.
    if (++delivered === 4)
      throw new Error("response lost after durable checkpoint");
    return result;
  };
  await assert.rejects(runBuildInvestigation(f.options), /response lost/);
  const resumed = adapters(f.saved);
  resumed.options.patch = "saved-cumulative-patch";
  await runBuildInvestigation(resumed.options);
  assert.equal(resumed.calls.diagnose.length, 0);
  assert.equal(resumed.calls.prepare.length, 2);
  assert.deepEqual(resumed.calls.restore, ["saved-cumulative-patch"]);
  assert.equal(resumed.calls.finish, 1);
});
test("refuses incomplete/duplicate/foreign per-case model findings", () => {
  for (const ids of [[1], [1, 1], [1, 3]])
    assert.throws(() =>
      parseCaseTriages(
        { findings: ids.map((itemId) => ({ itemId, triage: {} })) },
        [1, 2],
        (v) => v,
      ),
    );
  assert.equal(
    parseCaseTriages(
      {
        findings: [1, 2].map((itemId) => ({
          itemId,
          triage: { cause: "unknown" },
        })),
      },
      [1, 2],
      (v) => v,
    ).findings.length,
    2,
  );
});
