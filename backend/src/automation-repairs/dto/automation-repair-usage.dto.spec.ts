import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CompleteAutomationRepairJobDto } from './automation-repair-worker.dto';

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
});
