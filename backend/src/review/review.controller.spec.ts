import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { REQUIRED_SCOPE_KEY } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { ReviewController } from './review.controller';
import { PromoteReviewCasesDto, ReviewQueryDto } from './dto/review-query.dto';

describe('Review request boundaries', () => {
  it('requires BOTH read scopes on every read endpoint and case-write on promotion', () => {
    const reflector = new Reflector();
    for (const method of ['list', 'runs', 'runReview', 'promote'] as const) {
      const meta = reflector.get(REQUIRED_SCOPE_KEY, ReviewController.prototype[method]);
      expect(meta.all).toBe(true);
      expect(meta.scopes).toContain(Scope.READ_TEST_CASES);
      expect(meta.scopes).toContain(Scope.READ_TEST_RUNS);
      if (method === 'promote') expect(meta.scopes).toContain(Scope.WRITE_TEST_CASES);
    }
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
});
