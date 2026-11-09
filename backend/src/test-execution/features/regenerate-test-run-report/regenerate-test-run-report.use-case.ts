import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestRunReportPollStatus } from '@testsaurus/shared';
import { TestRunReportGeneration } from '../../domain/test-run-report-generation.entity';
import { TestRunReportSource } from '../../domain/test-run-report-source.entity';
import { TestRunReportLifecycle } from '../../domain/test-run-report-lifecycle';

@Injectable()
export class RegenerateTestRunReportUseCase {
  constructor(
    @InjectRepository(TestRunReportGeneration)
    private readonly generationRepo: Repository<TestRunReportGeneration>,
    @InjectRepository(TestRunReportSource)
    private readonly sourceRepo: Repository<TestRunReportSource>,
    private readonly lifecycle: TestRunReportLifecycle,
  ) {}

  async execute(input: { projectId: number; runId: number; build: number }): Promise<TestRunReportPollStatus> {
    const { projectId, runId, build } = input;
    const execution = await this.lifecycle.resolveExecution(projectId, runId, build);
    const source = await this.sourceRepo.findOne({
      where: { testRunExecutionId: execution.id },
      order: { createdAt: 'DESC' },
    });
    if (!source?.storageKey) {
      throw new BadRequestException('No retained Allure source to regenerate from.');
    }
    await this.lifecycle.supersedeActiveGenerations(execution.id);
    const revision = await this.lifecycle.nextRevision(execution.id);
    await this.generationRepo.save(
      this.generationRepo.create({
        testRunExecutionId: execution.id,
        sourceId: source.id,
        revision,
        status: 'queued',
        claimToken: null,
        attemptCount: 0,
        errorSummary: null,
        publishedAt: null,
        environment: null,
        executor: null,
        overviewCache: null,
      }),
    );
    return this.lifecycle.getPollStatus(projectId, runId, build);
  }
}
