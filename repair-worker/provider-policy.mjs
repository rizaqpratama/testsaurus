import { randomUUID } from 'node:crypto';

/** Policy does not inspect model text. Persistence/restoration are trusted hooks. */
export async function runWithProviderFallback({ configuration, selection, phase, batch = 0,
  deadline, execute, restore, record, onSwitch, assertActive, now = Date.now,
  sleep = ms => new Promise(resolve=>setTimeout(resolve,ms)) }) {
  let route = selection[phase] === 'google' ? configuration.fallback : configuration.primary;
  if (!route) throw new Error('Selected fallback is not configured');
  let retried = false, sequence = 0;
  while (true) {
    assertActive();
    const remaining = deadline - now();
    if (remaining < 1) throw new Error('Repair agent reached its time budget');
    if (sequence) await restore();
    assertActive();
    const execution = { id: randomUUID(), phase, batch, sequence: ++sequence,
      provider: route.provider, requestedModel: route.model, status: 'started',
      startedAt: new Date(now()).toISOString(), usage: null };
    await record(execution);
    let result, thrown, primarySliceExpired=false;
    // Keep provider fallback time plus bounded kill/persistence overhead.
    const reserve = route.provider === 'cursor' && configuration.fallback && remaining > configuration.minRemainingMs+20_000
      ? configuration.minRemainingMs+20_000 : 0;
    try { result = await execute(route,Math.max(1,deadline-now()-reserve)); }
    catch(error) {
      if(error.code==='PROCESS_TIMEOUT' && reserve>0 && now()<deadline) {
        primarySliceExpired=true;
        result={exitCode:1,structured:null,report:'',usage:error.repairUsage ?? null,
          sessionId:error.repairSessionId ?? null,failure:{kind:'transient'}};
      } else thrown = error;
    }
    const failure = result?.failure;
    await record({ ...execution, status: thrown ? 'failed' : result?.structured ? 'completed' : 'failed',
      finishedAt: new Date(now()).toISOString(), usage: result?.usage ?? thrown?.repairUsage ?? null,
      ...((result?.sessionId ?? thrown?.repairSessionId) ? {sessionId:result?.sessionId ?? thrown.repairSessionId} : {}),
      ...(failure ? {failureKind:failure.kind} : {}) });
    assertActive();
    if (now()>=deadline) throw new Error('Repair agent reached its time budget');
    if (thrown) throw thrown;
    const finished={...result,executionId:execution.id};
    if (result?.structured || !failure || !['quota','rate_limit','transient'].includes(failure.kind)) return finished;
    if (route.provider === 'google' || !configuration.fallback) return finished;
    const left = deadline-now();
    const retryDelay = failure.retryAfterMs ?? 1000;
    if (!primarySliceExpired && !retried && failure.kind !== 'quota' && retryDelay <= 15_000 && left-retryDelay > configuration.minRemainingMs+20_000) {
      retried = true; await sleep(retryDelay); continue;
    }
    if (left < configuration.minRemainingMs) return finished;
    route = configuration.fallback;
    selection[phase] = 'google';
    await onSwitch({ phase, provider:'google',reason:failure.kind });
  }
}
