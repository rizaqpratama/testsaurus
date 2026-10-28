import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TestRunsService } from './test-runs.service';

const token = '3a375f04-364a-4a30-962e-4c2932a37cb9';
const run = { id: 142, currentExecutionId: 999 };
function subject(execution: Record<string, unknown> | null) {
  const service = Object.create(TestRunsService.prototype) as any;
  service.executionRepo = { findOne: vi.fn().mockResolvedValue(execution) };
  service.getExecutionOrCurrent = vi.fn().mockResolvedValue({ id: 999 });
  return service;
}

describe('report ingestion attempt routing', () => {
  it('routes an attempt-bound callback to a historical build before GitHub correlation', async () => {
    const historical = { id: 312, reportAttemptId: token, githubRunId: null, reportGithubAttempt: null };
    const service = subject(historical);
    await expect(service.resolveIngestExecution(run, { executionAttemptId: token, githubRunId: '39196888994' }))
      .resolves.toEqual(historical);
    expect(service.getExecutionOrCurrent).not.toHaveBeenCalled();
  });
  it('rejects unknown run IDs rather than mutating the current build', async () => {
    const service = subject(null);
    await expect(service.resolveIngestExecution(run, { githubRunId: 'unknown' })).rejects.toBeInstanceOf(ConflictException);
    expect(service.getExecutionOrCurrent).not.toHaveBeenCalled();
  });
  it('rejects callbacks from a superseded Testsaurus attempt', async () => {
    await expect(subject(null).resolveIngestExecution(run, { executionAttemptId: token })).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects a mismatched GitHub run even when the attempt token is valid', async () => {
    const service = subject({ id: 312, reportAttemptId: token, githubRunId: 'new-run' });
    await expect(service.resolveIngestExecution(run, { executionAttemptId: token, githubRunId: 'old-run' }))
      .rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects an older GitHub rerun callback', async () => {
    const service = subject({ id: 312, reportAttemptId: token, githubRunId: '39196888994', reportGithubAttempt: 2 });
    await expect(service.resolveIngestExecution(run, { githubRunId: '39196888994', githubRunAttempt: 1 }))
      .rejects.toBeInstanceOf(ConflictException);
  });
  it('keeps the legacy no-correlation route for existing callers', async () => {
    const service = subject(null);
    await expect(service.resolveIngestExecution(run, {})).resolves.toEqual({ id: 999 });
  });
  it('requires correlation for a newly dispatched plan carrying an attempt token', async () => {
    const service = subject(null);
    service.reports = {};
    service.getExecutionOrCurrent.mockResolvedValue({ id: 999, jobPlanYaml: 'NV_QA_TESTSAURUS_EXECUTION_ATTEMPT_ID: token' });
    await expect(service.resolveIngestExecution(run, {})).rejects.toBeInstanceOf(ConflictException);
  });
  it('treats identical bytes from a newer GitHub attempt as a new acceptance', async () => {
    const execution = { id: 322, reportAttemptId: token, githubRunId: '39196888994', reportGithubAttempt: 1, lastAcceptedGithubRunAttempt: 1 };
    const service = subject(execution);
    const current = { ...run, items: [], executionMode: 'automated', currentExecutionId: 322 };
    service.findOne = vi.fn().mockResolvedValue(current);
    service.ingestRepo = { findOne: vi.fn().mockResolvedValue(null) };
    service.itemRepo = { save: vi.fn(), find: vi.fn().mockResolvedValue([]) };
    service.deriveExecutionSummary = vi.fn().mockResolvedValue({});
    const result = await service.prepareAutomatedIngest({
      runId: 142, idempotencyKey: 'new-delivery', results: [], sourceDigest: 'a'.repeat(64),
      executionAttemptId: token, githubRunId: '39196888994', githubRunAttempt: 2,
    });
    expect(result.existingRun).toBeUndefined();
    expect(result.githubRunAttempt).toBe(2);
    expect(execution.reportGithubAttempt).toBe(2);
    await expect(service.resolveIngestExecution(run, { executionAttemptId: token, githubRunAttempt: 1 })).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects cross-run idempotency key reuse before loading another run', async () => {
    const service = subject(null);
    service.ingestRepo = { findOne: vi.fn().mockResolvedValue({ testRunId: 10 }) };
    service.findOne = vi.fn();
    await expect(service.prepareAutomatedIngest({ runId: 142, results: [], idempotencyKey: 'same-key' }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(service.findOne).not.toHaveBeenCalled();
  });
});
