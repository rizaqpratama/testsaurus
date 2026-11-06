import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { createHash } from 'crypto';
import { StorageService } from '../../storage/storage.service';
import { TestRunReportLifecycle } from './test-run-report-lifecycle';
import { IngestTestRunResultsDto } from '../../test-runs/dto/ingest-test-run-results.dto';
import { TestRun } from './test-run.entity';
import { TestRunReader } from './test-run-reader';
import { IngestResultParsers } from './ingest-result-parsers';
import { AutomatedIngest } from './automated-ingest';

@Injectable()
export class GithubResultsIngestion {
  constructor(
    private readonly storage: StorageService,
    private readonly reader: TestRunReader,
    private readonly parsers: IngestResultParsers,
    private readonly ingest: AutomatedIngest,
    @Optional() private readonly testRunReports?: TestRunReportLifecycle,
  ) {}

  async ingestGithubJunitFile(
    dto: IngestTestRunResultsDto,
    file: Express.Multer.File,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    if (this.parsers.isZipIngestFile(file)) {
      const digest = dto.sourceDigest ?? createHash('sha256').update(file.buffer).digest('hex');
      if (dto.sourceDigest && dto.sourceDigest !== digest) throw new BadRequestException('Report digest mismatch');
      dto = { ...dto, sourceDigest: digest };
      if (dto.executionId && dto.githubRunAttempt) {
        const rawKey = this.parsers.buildRawIngestArtifactKey(dto.runId, dto.executionId, dto.githubRunAttempt, digest);
        await this.storage.upload(file.buffer, rawKey, 'application/zip');
        dto = { ...dto, qaReportsArtifact: rawKey };
      }
      return this.ingest.completeGithubZipIngest(dto, await this.parsers.parseReportsZip(file.buffer), idempotencyKeyHeader, file.buffer);
    }
    return this.parsers.ingestJunitXmlFile(
      dto,
      file,
      (nextDto, nextIdempotencyKey) => this.ingestGithubResults(nextDto, nextIdempotencyKey),
      'GitHub ingest file must be a JUnit XML report or a reports zip',
      idempotencyKeyHeader,
    );
  }

  async ingestGithubQaArtifact(
    dto: IngestTestRunResultsDto,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    return this.ingest.ingestQaArtifact(dto, idempotencyKeyHeader);
  }

  async ingestGithubResults(
    dto: IngestTestRunResultsDto,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    const finalized = await this.ingest.finalizeGithubResults(dto, idempotencyKeyHeader);
    if (finalized.prepared.existingRun) {
      return finalized.run;
    }
    await this.ingest.persistIngestRecord(finalized.prepared, finalized.run.id);
    if (finalized.prepared.execution) {
      void this.testRunReports?.markUnavailable(
        finalized.prepared.execution.id,
        'This build has no Allure results.',
      );
    }
    await this.ingest.dispatchIngestNotification(finalized);
    return this.reader.findOne(finalized.run.id);
  }
}
