import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { TestRunReportsService } from './test-run-reports.service';

const POLL_MS = 1500;

@Injectable()
export class TestRunReportsWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TestRunReportsWorkerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(private readonly reports: TestRunReportsService) {}

  async onModuleInit(): Promise<void> {
    await this.reports.recoverStaleProcessing();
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
      let id = await this.reports.claimNextGeneration();
      while (id) {
        await this.reports.processGeneration(id);
        id = await this.reports.claimNextGeneration();
      }
    } catch (error) {
      this.logger.error('Report generation worker tick failed', error instanceof Error ? error.stack : undefined);
    } finally {
      this.running = false;
    }
  }
}
