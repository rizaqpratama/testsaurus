import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ClaimAutomationRepairJobDto, CompleteAutomationRepairJobDto, RecordAutomationRepairExecutionDto } from './automation-repair-worker.dto';

describe('repair usage payload validation', () => {
  const completion = { leaseToken: 'lease', status: 'failed', diagnosis: 'Interrupted' };
  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1000'])('rejects invalid nested token count %s', async (inputTokens) => {
    const dto = plainToInstance(CompleteAutomationRepairJobDto, { ...completion, usage: { triage: { inputTokens, cachedInputTokens: 0, outputTokens: 1 } } });
    expect(await validate(dto)).not.toHaveLength(0);
  });
  it('accepts measured zero and explicitly missing interrupted phase usage', async () => {
    const dto = plainToInstance(CompleteAutomationRepairJobDto, { ...completion, usage: { triage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }, repair: null } });
    expect(await validate(dto)).toHaveLength(0);
  });
  it('accepts Cursor cache-write counts and accounting provenance', async () => {
    const dto = plainToInstance(CompleteAutomationRepairJobDto, { ...completion, usage: {
      triage: { inputTokens: 18_025, cachedInputTokens: 12_511, outputTokens: 123, cacheWriteTokens: 0, model: 'composer-2.5', accounting: { source: 'cursor_terminal', coverage: 'partial' } },
      repair: null,
    } });
    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
    expect(dto.usage!.repair).toBeNull();
    expect(dto.usage!.triage).toMatchObject({ cacheWriteTokens: 0, accounting: { source: 'cursor_terminal', coverage: 'partial' } });
  });
  it.each([-1, 1.5, '0', false])('rejects invalid cache-write count %s', async (cacheWriteTokens) => {
    const dto = plainToInstance(CompleteAutomationRepairJobDto, { ...completion, usage: { repair: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 1, cacheWriteTokens } } });
    expect(await validate(dto)).not.toHaveLength(0);
  });
  it('rejects unknown accounting sources or coverages and non-boolean model uncertainty', async () => {
    for (const usage of [
      { triage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, accounting: { source: 'estimate' } } },
      { triage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, accounting: { coverage: 'complete' } } },
      { triage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, modelUncertain: 'yes' } },
    ]) {
      const dto = plainToInstance(CompleteAutomationRepairJobDto, { ...completion, usage });
      expect(await validate(dto)).not.toHaveLength(0);
    }
  });
  it('accepts additive Cursor metadata and preserves legacy Codex metadata', async () => {
    for (const runtimeMetadata of [
      { agentProvider: 'cursor', cursorVersion: '2026.10.16-e3cb207', requestedModel: 'composer-2.5' },
      { codexVersion: 'codex-cli 0.162.1' },
      { harness: 'opencode', primaryProvider: 'deepseek', requestedModel: 'deepseek-flash', secondaryModel: 'deepseek-v4.1-flash-free' },
      { harness: 'opencode', requestedModel: 'composer-2.5', imagePrimaryModel: 'deepseek-flash' },
    ]) {
      const dto = plainToInstance(ClaimAutomationRepairJobDto, { workerId: 'worker', protocolVersion: 2, runtimeMetadata });
      expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
      expect(dto.runtimeMetadata).toMatchObject(runtimeMetadata);
    }
  });
  it('accepts persisted OpenCode secondary selection', async () => {
    const dto = plainToInstance(RecordAutomationRepairExecutionDto, { leaseToken: 'lease', selectFallbackFor: 'triage', fallbackProvider: 'opencode' });
    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
  });
  it('rejects unknown agent providers and unbounded runtime model values', async () => {
    for (const runtimeMetadata of [{ agentProvider: 'other' }, { requestedModel: 'x'.repeat(101) }]) {
      const dto = plainToInstance(ClaimAutomationRepairJobDto, { workerId: 'worker', protocolVersion: 2, runtimeMetadata });
      expect(await validate(dto)).not.toHaveLength(0);
    }
  });
});
