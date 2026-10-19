import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { IngestTestRunResultsDto } from './ingest-test-run-results.dto';

describe('ingest execution target validation', () => {
  it.each([undefined, 100, '100'])('accepts an optional numeric executionId: %s', async (executionId) => {
    const dto = plainToInstance(IngestTestRunResultsDto, { runId: 1, executionId });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.executionId).toBe(executionId === undefined ? undefined : 100);
  });

  it.each([0, -1, 1.5, 'abc', Number.MAX_SAFE_INTEGER + 1])('rejects invalid executionId: %s', async (executionId) => {
    const dto = plainToInstance(IngestTestRunResultsDto, { runId: 1, executionId });
    expect((await validate(dto)).some((error) => error.property === 'executionId')).toBe(true);
  });
});
