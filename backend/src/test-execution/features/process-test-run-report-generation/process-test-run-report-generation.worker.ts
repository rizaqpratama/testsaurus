import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ProcessTestRunReportGenerationUseCase } from './process-test-run-report-generation.use-case';

const POLL_MS = 1500;

/** Polls for queued report generations and processes them one at a time. */
@Injectable()
export class ProcessTestRunReportGenerationWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProcessTestRunReportGenerationWorker.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(private readonly generations: ProcessTestRunReportGenerationUseCase) {}

  async onModuleInit(): Promise<void> {
    await this.generations.recoverStale();
    this.timer = setInterval(() => {
      void this.tick();
    }, POLL_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      let id = await this.generations.claimNext();
      while (id) {
        await this.generations.execute({ generationId: id });
        id = await this.generations.claimNext();
      }
    } catch (error) {
      this.logger.error('Report generation worker tick failed', error instanceof Error ? error.stack : undefined);
    } finally {
      this.running = false;
    }
  }
}
