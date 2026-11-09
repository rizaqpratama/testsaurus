import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadRuntimeState } from './runtime-state';

/** Age only an owned E2E run; deterministic retention testing never waits for wall time. */
export function ageOwnedRun(projectId: number, runId: number) {
  const state = loadRuntimeState();
  if (!state || !/^testsaurus-e2e-\d+$/.test(state.projectName)
    || path.resolve(state.composeFile) !== path.resolve('..', 'compose.e2e.yml')
    || ![projectId, runId].every(id => Number.isSafeInteger(id) && id > 0)) {
    throw new Error('Run aging requires the owned disposable E2E stack');
  }
  const sql = `UPDATE test_runs r SET "createdAt" = CURRENT_TIMESTAMP - INTERVAL '40 days'
    FROM projects p WHERE r.id = ${runId} AND r."projectId" = ${projectId} AND p.id = r."projectId"
    AND (p.name LIKE 'E2E catalog %' OR p.name LIKE 'E2E other project %') RETURNING r.id`;
  const result = execFileSync('docker', ['compose', '-p', state.projectName, '-f', state.composeFile, 'exec', '-T',
    'postgres', 'psql', '-U', 'testsaurus_e2e', '-d', 'testsaurus_e2e', '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', sql],
  { encoding: 'utf8', timeout: 15_000 });
  if (result.trim() !== String(runId)) throw new Error('Owned run was not aged');
}

/** Cleanup only: undo this test's platform default, including the null initial state. */
export function restoreOwnedModelDefault(cardId: number, previousDefaultId: number | null) {
  const state = loadRuntimeState();
  if (!state || !/^testsaurus-e2e-\d+$/.test(state.projectName)
    || path.resolve(state.composeFile) !== path.resolve('..', 'compose.e2e.yml')
    || !Number.isSafeInteger(cardId) || cardId <= 0
    || (previousDefaultId !== null && (!Number.isSafeInteger(previousDefaultId) || previousDefaultId <= 0))) {
    throw new Error('Model cleanup requires the owned disposable E2E stack');
  }
  const sql = `UPDATE llm_platform_settings s SET "defaultSystemModelCardId" = ${previousDefaultId ?? 'NULL'}
    FROM llm_model_cards c WHERE s.id = 1 AND c.id = ${cardId}
    AND c."displayName" LIKE 'E2E UI system model %' AND c.kind = 'system'
    AND s."defaultSystemModelCardId" = c.id`;
  execFileSync('docker', ['compose', '-p', state.projectName, '-f', state.composeFile, 'exec', '-T',
    'postgres', 'psql', '-U', 'testsaurus_e2e', '-d', 'testsaurus_e2e', '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', sql],
  { encoding: 'utf8', timeout: 15_000 });
}
