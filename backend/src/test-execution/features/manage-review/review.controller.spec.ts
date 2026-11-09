import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { REQUIRED_SCOPE_KEY } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { PromoteReviewCasesDto, ReviewQueryDto } from './review-query.dto';
import { ReviewController } from './review.controller';

describe('Review request boundaries', () => {
  it('requires BOTH read scopes on every read endpoint and case-write on promotion', () => {
    const reflector = new Reflector();
    for (const method of ['list', 'runs', 'runReview', 'promote', 'promoteRun'] as const) {
      const meta = reflector.get(REQUIRED_SCOPE_KEY, ReviewController.prototype[method]);
      expect(meta.all).toBe(true);
      expect(meta.scopes).toContain(Scope.READ_TEST_CASES);
      expect(meta.scopes).toContain(Scope.READ_TEST_RUNS);
      if (method === 'promote' || method === 'promoteRun') expect(meta.scopes).toContain(Scope.WRITE_TEST_CASES);
    }
  });

  it('forwards run promotion with the URL project/run and authenticated audit actor', () => {
    const service = { promote: vi.fn() };
    const controller = new ReviewController(service as any);
    controller.promoteRun(1, 10, { ids: [1, 2] }, { user: { id: 42, auth0Sub: 'auth0|reviewer' } } as any);
    expect(service.promote).toHaveBeenCalledWith(1, [1, 2], { id: 42, sub: 'auth0|reviewer' }, 10);
  });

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
    const service = { list: vi.fn() };
    const controller = new ReviewController(service as any);
    expect(() => controller.list(1, 'unknown', new ReviewQueryDto())).toThrow('Unknown review queue');
    expect(service.list).not.toHaveBeenCalled();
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
