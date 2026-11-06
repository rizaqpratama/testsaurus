import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { TestRun } from '../../domain/test-run.entity';
import { TestRunReader } from '../../domain/test-run-reader';

@Injectable()
export class ListTestRunExecutionsUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly reader: TestRunReader,
  ) {}

  async execute(input: { runId: number; query?: { page?: number; limit?: number; index?: number } }): Promise<{ data: TestRunExecution[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const { runId, query } = input;
    const run = await this.runRepo.findOne({ where: { id: runId } });
    if (!run) throw new NotFoundException(`Test run #${runId} not found`);

    const page = query?.page ?? 1;
    const limit = Math.min(query?.limit ?? 5, 50);
    const skip = (page - 1) * limit;
    const where: FindOptionsWhere<TestRunExecution> = { testRunId: runId };
    if (query?.index != null) where.executionIndex = query.index;

    const [data, total] = await this.executionRepo.findAndCount({
      where,
      order: { executionIndex: 'DESC' },
      take: limit,
      skip,
    });
    for (const execution of data) {
      const items = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
      execution.summary = this.reader.computeExecutionSummary(items);
    }
    await this.reader.attachIngestDiagnostics(data);
    return { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }
}
