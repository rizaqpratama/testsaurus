import { Injectable } from '@nestjs/common';
import { GithubResultsIngestion } from '../../domain/github-results-ingestion';
import { IngestTestRunResultsDto } from '../../../test-runs/dto/ingest-test-run-results.dto';

/** Routes pipeline results to the matching ingest flow: QA artifact, reports zip or JUnit upload, or inline results. */
@Injectable()
export class IngestGithubTestRunResultsUseCase {
  constructor(private readonly ingestion: GithubResultsIngestion) {}

  execute(input: { dto: IngestTestRunResultsDto; file?: Express.Multer.File; idempotencyKey?: string }) {
    const { dto, file, idempotencyKey } = input;
    if (dto.qaReportsArtifact) {
      return this.ingestion.ingestGithubQaArtifact(dto, idempotencyKey);
    }
    return file
      ? this.ingestion.ingestGithubJunitFile(dto, file, idempotencyKey)
      : this.ingestion.ingestGithubResults(dto, idempotencyKey);
  }
}
