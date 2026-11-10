import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRun } from '../../domain/test-run.entity';
import { TestRunReader } from '../../domain/test-run-reader';

@Injectable()
export class GetTestRunExecutionUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly reader: TestRunReader,
  ) {}

  async execute(input: { runId: number; executionId: number }): Promise<TestRunExecution> {
    const { runId, executionId } = input;
    const run = await this.runRepo.findOne({ where: { id: runId }, select: ['id', 'projectId'] });
    if (!run) throw new NotFoundException(`Test run #${runId} not found`);
    const execution = await this.executionRepo.findOne({
      where: { id: executionId, testRunId: runId },
    });
    if (!execution) {
      throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
    }
    execution.items = await this.reader.loadExecutionItems(execution.id);
    execution.summary = this.reader.computeExecutionSummary(execution.items);
    await this.reader.attachIngestDiagnostics([execution]);
    await this.reader.attachIngestHistory([execution]);
    await this.reader.attachExecutionPlan(execution, run.projectId);
    return execution;
  }
}
