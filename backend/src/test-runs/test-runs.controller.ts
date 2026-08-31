import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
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
import { StorageService } from '../storage/storage.service';
import { CreateTestRunDto } from './dto/create-test-run.dto';
import { UpdateTestRunDto } from './dto/update-test-run.dto';
import { UpdateTestRunItemDto } from './dto/update-test-run-item.dto';
import { AddTestRunItemsDto } from './dto/add-test-run-items.dto';
import { PostJiraCommentDto } from './dto/post-jira-comment.dto';
import { IngestTestRunResultsDto } from './dto/ingest-test-run-results.dto';
import { IngestBambooResultsDto } from './dto/ingest-bamboo-results.dto';
import { QueryTestRunDto } from './dto/query-test-run.dto';
import { SyncTestRunSnapshotsDto } from './dto/sync-test-run-snapshots.dto';
import { TriggerExecutionDto } from './dto/trigger-execution.dto';
import { ListTestRunExecutionsQueryDto } from './dto/list-test-run-executions.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import {
  artifactFileFilter,
  isInlineSafeExtension,
  resolveSafeContentType,
  safeDownloadFilename,
} from './artifact-upload-policy';
import { User } from '../users/user.entity';

@Controller()
export class TestRunsController {
  constructor(
    private readonly service: TestRunsService,
    private readonly storage: StorageService,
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

  @Delete('test-runs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TEST_RUNS, 'TestRun')
  remove(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.service.remove(id, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Post('test-runs/:id/github/dispatch')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  dispatchToGithub(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.service.dispatchToGithub(id, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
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

  @Post('test-runs/:id/bamboo/run-new')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  runNewBambooBuild(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.service.runNewBambooBuild(id, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Post('test-runs/:id/bamboo/rerun')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  rerunBambooBuild(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user?: User },
    @Body() dto?: TriggerExecutionDto,
  ) {
    return this.service.rerunBambooBuild(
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
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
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

  @Post('runs/ingest/bamboo')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRun')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  ingestBamboo(
    @Body() dto: IngestBambooResultsDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: { headers: Record<string, string | undefined> },
  ) {
    const idempotencyKey = req.headers['x-idempotency-key'];
    if (dto.qaReportsArtifact) {
      return this.service.ingestBambooQaArtifact(dto, idempotencyKey);
    }
    return file
      ? this.service.ingestBambooJunitFile(dto, file, idempotencyKey)
      : this.service.ingestBambooResults(dto, idempotencyKey);
  }

  @Patch('test-run-items/:id')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  updateItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestRunItemDto,
    @Req() req: { user?: User },
  ) {
    return this.service.updateItem(id, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Patch('runs/:runId/items/:itemId')
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  updateRunItem(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: UpdateTestRunItemDto,
    @Req() req: { user?: User },
  ) {
    return this.service.updateItemInRun(runId, itemId, dto, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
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
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), fileFilter: artifactFileFilter }))
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  uploadArtifact(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
    @Body('stepIndex') stepIndex?: string,
  ) {
    if (!file) throw new BadRequestException('No file was uploaded, or the file type is not allowed.');
    const key = `${uuidv4()}${extname(file.originalname)}`;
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
    res.setHeader('Content-Type', resolveSafeContentType(objectKey));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const disposition = isInlineSafeExtension(objectKey) ? 'inline' : 'attachment';
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeDownloadFilename(objectKey)}"`);
    if (contentLength) res.setHeader('Content-Length', contentLength);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    body.pipe(res);
  }
}
