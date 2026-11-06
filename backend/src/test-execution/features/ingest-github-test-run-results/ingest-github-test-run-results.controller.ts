import {
  Body,
  Controller,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { MAX_INGEST_UPLOAD_BYTES } from '../../../test-runs/artifact-file-types';
import { IngestTestRunResultsDto } from '../../../test-runs/dto/ingest-test-run-results.dto';
import { IngestGithubTestRunResultsUseCase } from './ingest-github-test-run-results.use-case';

@ApiTags('TestRuns')
@Controller()
export class IngestGithubTestRunResultsController {
  constructor(private readonly operation: IngestGithubTestRunResultsUseCase) {}

  @Post('runs/ingest')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRun')
  @ApiOperation({
    operationId: 'TestRunsController_ingest',
    summary: 'Ingest automated GitHub test results',
    description: `Accepts pipeline results for a routed execution. Transport is a reports zip from qaReportsArtifact or multipart file=@reports.zip (JUnit XML is also accepted for the file upload). JUnit identity uses tcRefId="@REF#IDX". A well-formed row token whose index is not a selected child stays unmatched and does not update a sibling. Supply workflowOutcome on final callbacks: selected items with no result remain not_executed, and failure permits an empty report while failing the execution. Legacy callbacks without workflowOutcome retain synthetic skip behavior. Requires EXECUTE_TEST_RUNS.`,
  })
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiCreatedResponse({ description: 'Ingest applied to the routed execution' })
  @ApiBadRequestResponse({ description: 'Missing results, invalid report, or ingest is not allowed for this run' })
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_INGEST_UPLOAD_BYTES, files: 1 } }),
  )
  ingest(
    @Body() dto: IngestTestRunResultsDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: { headers: Record<string, string | undefined> },
  ) {
    const idempotencyKey = req.headers['x-idempotency-key'];
    return this.operation.execute({ dto, file, idempotencyKey });
  }
}
