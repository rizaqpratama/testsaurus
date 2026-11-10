import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TEST_CASE_TRASH_RETENTION_DAYS, type TrashedTestCase } from '@testsaurus/shared';
import { TestCase } from '../../domain/test-case.entity';
import { parseFolderPath } from '../../domain/trash/trash-folder-path';

const DAY_MS = 86_400_000;

export interface TrashListQuery {
  q?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class ListTrashedTestCasesUseCase {
  constructor(@InjectRepository(TestCase) private readonly repo: Repository<TestCase>) {}

  async execute(input: { projectId: number; query: TrashListQuery }): Promise<{ items: TrashedTestCase[]; total: number }> {
    const { projectId, query } = input;
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const qb = this.repo
      .createQueryBuilder('tc')
      .withDeleted()
      .where('tc.projectId = :projectId AND tc.deletedAt IS NOT NULL', { projectId });
    const q = query.q?.trim();
    if (q) qb.andWhere('(tc.title ILIKE :q OR tc.refId ILIKE :q)', { q: `%${q.replace(/[%_\\]/g, '\\$&')}%` });
    const [rows, total] = await qb.orderBy('tc.deletedAt', 'DESC').addOrderBy('tc.id', 'DESC').skip((page - 1) * limit).take(limit).getManyAndCount();
    const now = Date.now();
    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        refId: row.refId,
        title: row.title,
        folderPath: parseFolderPath(row.deletedFolderPath)?.names ?? [],
        deletedAt: row.deletedAt as Date,
        deletedById: row.deletedById,
        trashBatchId: row.trashBatchId,
        isEmbedded: row.isEmbedded,
        daysRemaining: Math.max(0, Math.ceil(((row.deletedAt as Date).getTime() + TEST_CASE_TRASH_RETENTION_DAYS * DAY_MS - now) / DAY_MS)),
      })),
    };
  }
}
