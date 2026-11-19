import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { loadRuntimeState } from './runtime-state';

/** Seed provider provenance in this test's disposable DB; never dispatch a workflow. */
export function seedLocalReportExecution(projectId: number, runId: number, executionId: number) {
  const state = loadRuntimeState();
  if (!state || !/^testsaurus-e2e-\d+$/.test(state.projectName) ||
      path.resolve(state.composeFile) !== path.resolve('..', 'compose.e2e.yml') ||
      ![projectId, runId, executionId].every(id => Number.isSafeInteger(id) && id > 0)) {
    throw new Error('Report provenance seeding requires the owned isolated E2E stack and valid IDs');
  }
  // Only mark the newly created, integration-free execution belonging to this
  // fixture project. No credentials, commit, repository or workflow are seeded.
  const sql = `UPDATE test_run_executions e SET trigger = 'github'
    FROM test_runs r JOIN projects p ON p.id = r."projectId"
    WHERE e.id = ${executionId} AND e."testRunId" = ${runId}
      AND r.id = e."testRunId" AND p.id = ${projectId}
      AND p.name LIKE 'E2E catalog %' AND r."executionMode" = 'automated'
      AND e.status = 'created' AND e.trigger = 'manual'
      AND e."commit" IS NULL AND e."githubActorUserId" IS NULL
      AND e."githubRunId" IS NULL AND e."githubRepoOwner" IS NULL
      AND e."githubRepoName" IS NULL AND e."testSuiteWorkflowId" IS NULL
    RETURNING e.id`;
  const result = execFileSync('docker', [
    'compose', '-p', state.projectName, '-f', state.composeFile, 'exec', '-T',
    'postgres', 'psql', '-U', 'testsaurus_e2e', '-d', 'testsaurus_e2e',
    '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', sql,
  ], { encoding: 'utf8', timeout: 15_000 });
  if (result.trim() !== String(executionId)) throw new Error('Owned report execution provenance was not seeded');
}
