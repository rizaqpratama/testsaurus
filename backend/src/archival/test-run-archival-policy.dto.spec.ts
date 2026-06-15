import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateTestRunArchivalPolicyDto } from './dto/create-test-run-archival-policy.dto';

describe('CreateTestRunArchivalPolicyDto', () => {
  it('rejects invalid regex patterns', async () => {
    const dto = plainToInstance(CreateTestRunArchivalPolicyDto, {
      name: 'Archive broken regex',
      cronExpression: '0 2 * * *',
      olderThanDays: 30,
      nameMode: 'matches',
      namePattern: '[',
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'namePattern')).toBe(true);
  });

  it('rejects non-positive olderThanDays values', async () => {
    const dto = plainToInstance(CreateTestRunArchivalPolicyDto, {
      name: 'Archive recent runs',
      cronExpression: '0 2 * * *',
      olderThanDays: 0,
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'olderThanDays')).toBe(true);
  });

  it('accepts omitted optional criteria', async () => {
    const dto = plainToInstance(CreateTestRunArchivalPolicyDto, {
      name: 'Archive old runs',
      cronExpression: '0 2 * * *',
      olderThanDays: 30,
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });
});
