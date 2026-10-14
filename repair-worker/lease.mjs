/** Serialize renewals and tolerate outages only while the last confirmed lease is live. */
export function createWorkerLease({ heartbeat, onLost, onTransient = () => {}, getPhase,
  leaseMs = 300_000, intervalMs = 20_000, retryMs = 5000, now = Date.now }) {
  let deadline = now() + leaseMs;
  let closed = false;
  let lost = false;
  let timer;
  let pending = Promise.resolve();
  function fail(error) {
    if (!closed && !lost) { lost = true; onLost(error); }
    throw error;
  }
  async function send(body) {
    while (!closed && !lost) {
      if (now() >= deadline) return fail(new Error('The last confirmed worker lease expired; stopping this attempt'));
      try {
        const result = await heartbeat({ phase: getPhase(), ...body });
        deadline = now() + leaseMs;
        return result;
      } catch (error) {
        if (closed) return;
        if ((error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) || now() >= deadline) return fail(error);
        onTransient(error);
        await new Promise((resolve) => setTimeout(resolve, Math.min(retryMs, Math.max(0, deadline - now()))));
      }
    }
    if (lost) throw new Error('Worker lease was lost');
  }
  function renew(body = {}) {
    const request = pending.then(() => send(body));
    pending = request.catch(() => {});
    return request;
  }
  async function tick() {
    try { await renew(); } catch { /* onLost owns cancellation */ }
    if (!closed && !lost) timer = setTimeout(tick, intervalMs);
  }
  timer = setTimeout(tick, intervalMs);
  return { renew, close() { closed = true; clearTimeout(timer); }, get lost() { return lost; } };
}
