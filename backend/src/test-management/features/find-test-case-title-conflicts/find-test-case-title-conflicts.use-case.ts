import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { TestCaseTitleConflict } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { TestCase } from '../../../test-cases/test-case.entity';

const TITLE_CONFLICT_LIMIT = 5;

@Injectable()
export class FindTestCaseTitleConflictsUseCase {
  constructor(@InjectRepository(TestCase) private readonly repo: Repository<TestCase>) {}

  /**
   * Existing test cases in this project whose title matches `title` exactly,
   * ignoring case and surrounding whitespace. Backs the soft duplicate-name
   * warning on the test case form — it never blocks a write.
   *
   * Deliberately not routed through `search()`: `q` there is a fuzzy
   * multi-field ILIKE + trigram match whose results are ranked, paginated and
   * cached per project generation, so a per-keystroke probe would both miss
   * exact matches beyond the first page and pollute the list cache.
   *
   * Embedded scenarios are excluded — they are a separate namespace, keyed by
   * title for `call("…")` resolution, and have their own form.
   */
  async execute(input: { projectId: number; title: string; excludeId?: number }): Promise<TestCaseTitleConflict[]> {
    const { projectId, title, excludeId } = input;
    const normalized = title?.trim() ?? '';
    if (!normalized) return [];

    const qb = this.repo
      .createQueryBuilder('tc')
      .select(['tc.id', 'tc.refId', 'tc.title'])
      .where('tc."projectId" = :projectId', { projectId })
      .andWhere('LOWER(BTRIM(tc."title")) = LOWER(BTRIM(:title))', { title: normalized })
      .andWhere('tc."isEmbedded" = false')
      .orderBy('tc."id"', 'ASC')
      .limit(TITLE_CONFLICT_LIMIT);

    if (Number.isInteger(excludeId)) {
      qb.andWhere('tc."id" != :excludeId', { excludeId });
    }

    const rows = await qb.getMany();
    return rows.map((tc) => ({ id: tc.id, refId: tc.refId ?? null, title: tc.title }));
  }
}
