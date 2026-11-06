import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { TestRun } from '../../domain/test-run.entity';

@Injectable()
export class GetTestRunCaseListUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
  ) {}

  async execute(input: { id: number }): Promise<string[]> {
    const { id } = input;
    const run = await this.runRepo.findOne({ where: { id } });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    const items = await this.itemRepo.find({
      where: run.currentExecutionId
        ? { testRunExecutionId: run.currentExecutionId }
        : { testRunId: id },
      select: ['snapshotTitle'],
      order: { id: 'ASC' },
    });
    return items.map((i) => i.snapshotTitle);
  }
}
