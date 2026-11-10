import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { parseReviewQueue } from './review-queue';
import { PromoteReviewCasesDto, ReviewQueryDto } from './review-query.dto';

describe('Review request boundaries', () => {
  it('defaults to 100 and validates page/search/write limits', async () => {
    expect(new ReviewQueryDto().limit).toBe(100);
    expect(await validate(plainToInstance(ReviewQueryDto, { limit: '100', page: '2' }))).toHaveLength(0);
    for (const value of [{ page: 0 }, { page: 1.5 }, { limit: 101 }, { q: 'a'.repeat(201) }]) {
      expect((await validate(plainToInstance(ReviewQueryDto, value))).length).toBeGreaterThan(0);
    }
    for (const ids of [[], [0], [1.5], ['1'], new Array(101).fill(1)]) {
      expect((await validate(plainToInstance(PromoteReviewCasesDto, { ids }))).length).toBeGreaterThan(0);
    }
  });

  it('rejects unknown queues before querying', () => {
    expect(parseReviewQueue('stale')).toBe('stale');
    expect(parseReviewQueue('multiple-measured-runs')).toBe('multiple-measured-runs');
    expect(() => parseReviewQueue('unknown')).toThrow('Unknown review queue');
  });

  it('parses the shared multi-value filters and JSON metadata', async () => {
    const dto = plainToInstance(ReviewQueryDto, { status: 'active', priority: ['high', 'critical'],
      automationTestCoverage: 'stale', tags: ['smoke', 'regression'], metadata: '[{"key":"area","value":"checkout"}]' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto).toMatchObject({ status: ['active'], priority: ['high', 'critical'], automationTestCoverage: ['stale'],
      tags: ['smoke', 'regression'], metadata: [{ key: 'area', value: 'checkout' }] });
  });

  it.each([
    { status: 'unknown' }, { priority: 'urgent' }, { automationTestCoverage: 'unknown' },
    { tags: [42] }, { metadata: 'not json' }, { metadata: '[{"key":"area","value":3}]' },
  ])('rejects malformed structured filters %j', async (input) => {
    expect((await validate(plainToInstance(ReviewQueryDto, input))).length).toBeGreaterThan(0);
  });
});
