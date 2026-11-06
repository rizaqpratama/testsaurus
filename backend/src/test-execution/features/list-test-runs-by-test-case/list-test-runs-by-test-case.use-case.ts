import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestRunItem } from '../../domain/test-run-item.entity';

@Injectable()
export class ListTestRunsByTestCaseUseCase {
  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
  ) {}

  async execute(input: { testCaseId: number; limit?: number }): Promise<{ id: number; name: string; status: string; executionStatus: string; createdAt: Date }[]> {
    const { testCaseId, limit = 6 } = input;
    const items = await this.itemRepo
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.testRun', 'testRun')
      .where('item.testCaseId = :testCaseId', { testCaseId })
      .andWhere('item.testRunExecutionId = testRun.currentExecutionId')
      // A flattened Scenario Outline has a structural parent plus one child
      // per Examples row. History is one entry per run, so select the parent
      // (or normal item), never the resolved children.
      .andWhere('item.parentOutlineId IS NULL')
      .orderBy('testRun.createdAt', 'DESC')
      .take(limit)
      .getMany();
    return items.map((item) => ({
      id: item.testRun.id,
      name: item.testRun.name,
      status: item.testRun.status,
      executionStatus: item.executionStatus,
      createdAt: item.testRun.createdAt,
    }));
  }
}
