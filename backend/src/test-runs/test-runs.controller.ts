import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Put,
  Body,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
  Res,
  Req,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { Response } from 'express';
import { TestRunsService } from './test-runs.service';
import { GithubDispatchScheduleService } from './github-dispatch-schedule.service';
import {
  UpdateGithubDispatchScheduleDto,
  UpsertGithubDispatchScheduleDto,
} from './dto/github-dispatch-schedule.dto';
import { StorageService } from '../storage/storage.service';
import { CreateTestRunDto } from './dto/create-test-run.dto';
import { UpdateTestRunDto } from './dto/update-test-run.dto';
import { UpdateTestRunItemDto } from './dto/update-test-run-item.dto';
import { UpdateTestRunItemByTcRefIdDto } from './dto/update-test-run-item-by-tc-ref-id.dto';
import { UpdateTestRunAutomationConfigurationDto } from './dto/update-test-run-automation-configuration.dto';
import { ListTestRunConfigurationBranchesDto } from './dto/list-test-run-configuration-branches.dto';
import { AddTestRunItemsDto } from './dto/add-test-run-items.dto';
import { AddOutlineExecutionItemDto } from './dto/add-outline-execution-item.dto';
import { PostJiraCommentDto } from './dto/post-jira-comment.dto';
import { IngestTestRunResultsDto } from './dto/ingest-test-run-results.dto';
import { QueryTestRunDto } from './dto/query-test-run.dto';
import { SyncTestRunSnapshotsDto } from './dto/sync-test-run-snapshots.dto';
import { TriggerExecutionDto } from './dto/trigger-execution.dto';
import { ListTestRunExecutionsQueryDto } from './dto/list-test-run-executions.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import {
  assertAllowedArtifactUpload,
  contentDispositionHeader,
  resolveServedFile,
  MAX_ARTIFACT_UPLOAD_BYTES,
  MAX_INGEST_UPLOAD_BYTES,
} from './artifact-file-types';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import { User } from '../users/user.entity';
import {
  ApiBadRequestResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { API_KEY_AUTH_FLAG } from '../common/guards/api-key.guard';

type AuthenticatedRequest = {
  user?: User;
  [API_KEY_AUTH_FLAG]?: boolean;
};

@Controller()
export class TestRunsController {
  constructor(
    private readonly service: TestRunsService,
    private readonly storage: StorageService,
    private readonly githubDispatchScheduleService: GithubDispatchScheduleService,
  ) {}

  @Get('projects/:projectId/test-runs')
  @RequireScope(Scope.READ_TEST_RUNS)
  findByProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: QueryTestRunDto,
  ) {
    return this.service.findByProject(projectId, query);
  }

  @Get('test-cases/:id/test-runs')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestCase')
  findByTestCase(@Param('id', ParseIntPipe) id: number) {
    return this.service.findByTestCase(id);
  }

  @Post('projects/:projectId/test-runs')
  @RequireScope(Scope.WRITE_TEST_RUNS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestRunDto,
    @Req() req: { user?: User },
  ) {
    return this.service.create(projectId, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Get('test-runs/:id')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Query('executionId') executionId?: string,
  ) {
    const parsed = executionId != null ? Number(executionId) : undefined;
    return this.service.findOne(id, Number.isFinite(parsed) ? parsed : undefined);
  }

  @Get('test-runs/:id/executions')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  listExecutions(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ListTestRunExecutionsQueryDto,
  ) {
    return this.service.listExecutions(id, query);
  }

  @Get('test-runs/:id/executions/:executionId')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  findExecution(
    @Param('id', ParseIntPipe) id: number,
    @Param('executionId', ParseIntPipe) executionId: number,
  ) {
    return this.service.findExecution(id, executionId);
  }

  @Post('test-runs/:id/executions')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  startNewExecution(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.service.startNewExecution(id, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Post('test-runs/:runId/executions/:executionId/outline-items')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  addOutlineExecutionItem(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('executionId', ParseIntPipe) executionId: number,
    @Body() dto: AddOutlineExecutionItemDto,
    @Req() req: { user?: User },
  ) {
    return this.service.addOutlineExecutionItem(runId, executionId, dto.rowRef, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
  }

  @Delete('test-runs/:runId/executions/:executionId/outline-items/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  removeOutlineExecutionItem(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('executionId', ParseIntPipe) executionId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Req() req: { user?: User },
  ) {
    return this.service.removeOutlineExecutionItem(runId, executionId, itemId, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
  }

  @Get('test-runs/:id/test-case-list')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  findTestCaseList(@Param('id', ParseIntPipe) id: number) {
    return this.service.findTestCaseList(id);
  }

  @Patch('test-runs/:id')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestRunDto,
    @Req() req: { user?: User },
  ) {
    return this.service.update(id, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Get('test-runs/:id/automation-configuration')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  getAutomationConfiguration(@Param('id', ParseIntPipe) id: number) {
    return this.service.getAutomationConfiguration(id);
  }

  @Get('test-runs/:id/automation-configuration/branches')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  listAutomationConfigurationBranches(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ListTestRunConfigurationBranchesDto,
    @Req() req: { user?: User },
  ) {
    return this.service.listAutomationConfigurationBranches(id, query.workflowId, req.user?.id ?? null);
  }

  @Patch('test-runs/:id/automation-configuration')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  updateAutomationConfiguration(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestRunAutomationConfigurationDto,
    @Req() req: { user?: User },
  ) {
    return this.service.updateAutomationConfiguration(
      id,
      dto,
      { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
    );
  }

  @Delete('test-runs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TEST_RUNS, 'TestRun')
  async remove(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    const run = await this.service.findOne(id);
    await this.githubDispatchScheduleService.removeForTestRun(id, run.projectId);
    return this.service.remove(id, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Get('test-runs/:id/github/schedule')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  getGithubDispatchSchedule(@Param('id', ParseIntPipe) id: number) {
    return this.githubDispatchScheduleService.get(id);
  }

  @Put('test-runs/:id/github/schedule')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  upsertGithubDispatchSchedule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertGithubDispatchScheduleDto,
    @Req() req: { user?: User },
  ) {
    const actorUserId = req.user?.id;
    if (!actorUserId) {
      throw new BadRequestException('Authenticated user is required');
    }
    return this.githubDispatchScheduleService.upsert(id, actorUserId, dto);
  }

  @Patch('test-runs/:id/github/schedule')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  updateGithubDispatchSchedule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGithubDispatchScheduleDto,
    @Req() req: { user?: User },
  ) {
    const actorUserId = req.user?.id;
    if (!actorUserId) {
      throw new BadRequestException('Authenticated user is required');
    }
    return this.githubDispatchScheduleService.update(id, actorUserId, dto);
  }

  @Delete('test-runs/:id/github/schedule')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  deleteGithubDispatchSchedule(@Param('id', ParseIntPipe) id: number) {
    return this.githubDispatchScheduleService.remove(id);
  }

  @Post('test-runs/:id/github/schedule/trigger')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  triggerGithubDispatchSchedule(@Param('id', ParseIntPipe) id: number) {
    return this.githubDispatchScheduleService.trigger(id);
  }

  @Get('test-runs/:id/github/schedule/executions')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  listGithubDispatchScheduleExecutions(@Param('id', ParseIntPipe) id: number) {
    return this.githubDispatchScheduleService.executions(id);
  }

  @Post('test-runs/:id/github/dispatch')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  dispatchToGithub(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.service.dispatchToGithub(id, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
  }

  @Post('test-runs/:id/executions/:executionId/attempts/:attemptId/finish')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRun')
  finishAttempt(@Param('id', ParseIntPipe) id: number, @Param('executionId', ParseIntPipe) executionId: number, @Param('attemptId', ParseUUIDPipe) attemptId: string) {
    return this.service.finishAttempt(id, executionId, attemptId);
  }

  @Get('test-runs/:id/executions/:executionId/attempts/:attemptId/report-inputs')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  attemptReportInputs(@Param('id', ParseIntPipe) id: number, @Param('executionId', ParseIntPipe) executionId: number, @Param('attemptId', ParseUUIDPipe) attemptId: string) {
    return this.service.attemptReportInputs(id, executionId, attemptId);
  }

  @Get('test-runs/:id/executions/:executionId/attempts/:attemptId/raw-report')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  async attemptRawReport(@Param('id', ParseIntPipe) id: number, @Param('executionId', ParseIntPipe) executionId: number, @Param('attemptId', ParseUUIDPipe) attemptId: string, @Res() res: Response) {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="attempt.zip"');
    res.send(await this.service.attemptRawReport(id, executionId, attemptId));
  }

  @Get('test-runs/:id/executions/:executionId/attempts/:attemptId/evidence-links')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  attemptEvidenceLinks(@Param('id', ParseIntPipe) id: number, @Param('executionId', ParseIntPipe) executionId: number, @Param('attemptId', ParseUUIDPipe) attemptId: string) {
    return this.service.attemptEvidenceLinks(id, executionId, attemptId);
  }

  @Get('test-runs/:id/executions/:executionId/attempts/:attemptId/report-links')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  attemptReportLinks(@Param('id', ParseIntPipe) id: number, @Param('executionId', ParseIntPipe) executionId: number, @Param('attemptId', ParseUUIDPipe) attemptId: string) {
    return this.service.attemptReportLinks(id, executionId, attemptId);
  }

  @Post('test-runs/:id/executions/:executionId/attempts/:attemptId/reports')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRun')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_INGEST_UPLOAD_BYTES, files: 1 } }))
  publishAttemptReports(@Param('id', ParseIntPipe) id: number, @Param('executionId', ParseIntPipe) executionId: number, @Param('attemptId', ParseUUIDPipe) attemptId: string, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Report ZIP is required');
    return this.service.publishAttemptReports(id, executionId, attemptId, file);
  }

  @Post('test-runs/:id/github/rerun')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  rerunGithubBuild(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user?: User },
    @Body() dto?: TriggerExecutionDto,
  ) {
    return this.service.rerunGithubBuild(
      id,
      { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
      dto?.executionId,
    );
  }

  @Post('test-runs/:id/sync-snapshots')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  syncSnapshots(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SyncTestRunSnapshotsDto,
    @Req() req: { user?: User },
  ) {
    return this.service.syncSnapshots(
      id,
      dto.mode,
      { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
      dto.executionId,
    );
  }

  @Post('runs/ingest')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRun')
  @ApiOperation({
    summary: 'Ingest automated GitHub test results',
    description: `Accepts pipeline results for a routed execution. Transport is a reports zip from qaReportsArtifact or multipart file=@reports.zip (JUnit XML is also accepted for the file upload). JUnit identity uses tcRefId="@REF#IDX". A well-formed row token whose index is not a selected child stays unmatched and does not update a sibling. Selected children with no result become skipped; absent (unselected) children are not created. Requires EXECUTE_TEST_RUNS.`,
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
    if (dto.qaReportsArtifact) {
      return this.service.ingestGithubQaArtifact(dto, idempotencyKey);
    }
    return file
      ? this.service.ingestGithubJunitFile(dto, file, idempotencyKey)
      : this.service.ingestGithubResults(dto, idempotencyKey);
  }

  @Patch('test-run-items/:id')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  updateItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestRunItemDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updateItem(
      id,
      dto,
      { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
      { isApiKey: req[API_KEY_AUTH_FLAG] === true },
    );
  }

  @Patch('runs/:runId/items/:itemId')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  updateRunItem(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: UpdateTestRunItemDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updateItemInRun(
      runId,
      itemId,
      dto,
      {
        id: req.user?.id ?? null,
        sub: req.user?.auth0Sub ?? null,
      },
      { isApiKey: req[API_KEY_AUTH_FLAG] === true },
    );
  }

  @Patch('test-runs/:runId/executions/:executionId/items/by-tc-ref-id')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRun')
  updateItemByTcRefId(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('executionId', ParseIntPipe) executionId: number,
    @Body() dto: UpdateTestRunItemByTcRefIdDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const { tcRefId, ...update } = dto;
    return this.service.updateItemByTcRefId(
      runId,
      executionId,
      tcRefId,
      update,
      { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
      { isApiKey: req[API_KEY_AUTH_FLAG] === true },
    );
  }

  @Post('test-runs/:id/items')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  addItems(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddTestRunItemsDto,
    @Req() req: { user?: User },
  ) {
    return this.service.addItems(
      id,
      dto.testCaseIds,
      { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
      dto.executionId,
    );
  }

  @Delete('test-run-items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  removeItem(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user?: User },
  ) {
    return this.service.removeItem(id, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Post('test-run-items/:id/artifacts')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_ARTIFACT_UPLOAD_BYTES, files: 1 } }),
  )
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  uploadArtifact(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
    @Body('stepIndex') stepIndex?: string,
  ) {
    assertAllowedArtifactUpload(file);
    // The extension is validated above, so it is safe to carry into the key —
    // and the serve route reads the served content type back out of it.
    const key = `${uuidv4()}${extname(file.originalname).toLowerCase()}`;
    return this.service.uploadArtifact(id, file, key, stepIndex != null ? Number(stepIndex) : null);
  }

  @Post('test-run-items/:id/jira-comment')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  postJiraComment(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PostJiraCommentDto,
    @Req() req: { user: User },
  ) {
    return this.service.postJiraComment(id, dto, req.user.id);
  }

  @Delete('test-run-artifacts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunArtifact')
  deleteArtifact(@Param('id', ParseIntPipe) id: number) {
    return this.service.deleteArtifact(id);
  }

  @Post('test-runs/debug/backfill-snapshot-steps-list')
  @UseGuards(SuperAdminGuard)
  backfillSnapshotStepsList() {
    return this.service.backfillSnapshotStepsList();
  }

  // Served outside the api/v1 prefix via setGlobalPrefix exclusion in main.ts.
  // Issue #96: the guard resolves the owning project from the storage key, which
  // also confines this route to test-run artifacts — the bucket it reads from
  // holds backup archives and AI chat uploads too, and a key that belongs to no
  // artifact resolves to no project and is refused.
  @Get('uploads/*key')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRunArtifact')
  async serveFile(@Param('key') key: string | string[], @Res() res: Response) {
    const objectKey = Array.isArray(key) ? key.join('/') : key;
    const { body, contentLength } = await this.storage.getObjectStream(objectKey);

    // Content-Type comes from the stored key's extension, never from the
    // Content-Type the uploader declared — that header is attacker-controlled
    // and echoing it back would let an attachment execute as a page on this
    // origin. Anything unrecognised is served as an opaque download.
    const { contentType, inline } = resolveServedFile(objectKey);
    const downloadName = await this.service.resolveArtifactDownloadName(objectKey);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', contentDispositionHeader(inline, downloadName));
    // Stops browsers from second-guessing the type we just pinned down.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Backstop: if anything ever renders here, it can load nothing and run nothing.
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (contentLength) res.setHeader('Content-Length', contentLength);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    body.pipe(res);
  }
}
