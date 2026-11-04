import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestCase } from '../../../test-cases/test-case.entity';


@Injectable()
export class CountFolderTestCasesUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly testCaseRepo: Repository<TestCase>
  ) {}

  async execute(input: { projectId: number }): Promise<Record<number, number>> {
    const { projectId } = input;
    const rows = await this.testCaseRepo
      .createQueryBuilder('tc')
      .select('tc.folderId', 'folderId')
      .addSelect('COUNT(*)', 'count')
      .where('tc.projectId = :projectId', { projectId })
      .andWhere('tc.folderId IS NOT NULL')
      .groupBy('tc.folderId')
      .getRawMany<{ folderId: number; count: string }>();

    const counts: Record<number, number> = {};
    for (const row of rows) {
      counts[row.folderId] = parseInt(row.count, 10);
    }
    return counts;
  }
}
