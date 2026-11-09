import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Put,
  Body,
  Param,
  Query,
  ParseIntPipe,
  DefaultValuePipe,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
} from '@nestjs/common';
import { TestCasesService } from './test-cases.service';
import { CreateTestCaseDto } from './dto/create-test-case.dto';
import { UpdateTestCaseDto } from './dto/update-test-case.dto';
import { TestCaseQueryDto } from './dto/test-case-query.dto';
import { TitleConflictQueryDto } from './dto/title-conflict-query.dto';
import { DuplicateTestCaseDto } from './dto/duplicate-test-case.dto';
import { ReorderTestCasesDto } from './dto/reorder-test-cases.dto';
import { BulkTestCaseTagsDto } from './dto/bulk-test-case-tags.dto';
import { GherkinIssuesQueryDto } from './dto/gherkin-issues-query.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import { User } from '../users/user.entity';
import { ApiExcludeEndpoint } from '@nestjs/swagger';

/**
 * These filters became multi-valued, but `search-semantic` takes a raw body with
 * no DTO, so nothing coerces a single value the way TestCaseQueryDto does for the
 * GET routes. A bare string reaching `= ANY($n::text[])` is a 500
 * ("malformed array literal"), so normalise here — existing callers such as
 * mcp-server still send `status: 'active'`.
 */
const toArray = (value?: string | string[]): string[] | undefined => {
  if (value === undefined || value === null) return undefined;
  return Array.isArray(value) ? value : [value];
};

@Controller()
export class TestCasesController {
  constructor(private readonly service: TestCasesService) {}

  @Get('test-cases')
  @RequireScope(Scope.READ_TEST_CASES, null, { optional: true })
  search(@Query() query: TestCaseQueryDto, @Req() req: { user: User }) {
    return this.service.search(query, req.user);
  }

  @Get('projects/:projectId/test-cases')
  @RequireScope(Scope.READ_TEST_CASES)
  findByProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.service.findByProject(projectId, query);
  }

  @Get('folders/:folderId/test-cases')
  @RequireScope(Scope.READ_TEST_CASES)
  findByFolder(
    @Param('folderId', ParseIntPipe) folderId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.service.findByFolder(folderId, query);
  }

  @Get('projects/:projectId/steps')
  @RequireScope(Scope.READ_TEST_CASES)
  getSteps(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.getProjectSteps(projectId);
  }

  @Get('projects/:projectId/test-cases/metadata-keys')
  @RequireScope(Scope.READ_TEST_CASES)
  getMetadataKeys(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.getProjectMetadataKeys(projectId);
  }

  @Get('projects/:projectId/test-cases/gherkin-issues')
  @RequireScope(Scope.READ_TEST_CASES)
  scanGherkinIssues(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: GherkinIssuesQueryDto,
  ) {
    return this.service.scanGherkinIssues(projectId, query);
  }

  @Get('projects/:projectId/test-cases/title-conflicts')
  @RequireScope(Scope.READ_TEST_CASES)
  findTitleConflicts(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: TitleConflictQueryDto,
  ) {
    return this.service.findTitleConflicts(projectId, query.title, query.excludeId);
  }

  @Get('projects/:projectId/embedded-scenarios')
  @RequireScope(Scope.READ_EMBEDDED_SCENARIOS)
  findEmbedded(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.service.search({ ...query, projectId, isEmbedded: true }, null);
  }

  /**
   * Embedded scenarios for expanding `call("...")` steps in run screens. Includes
   * ones in Trash: a build that is running or finished must keep its sub-steps.
   */
  @Get('projects/:projectId/embedded-scenarios/step-source')
  @RequireScope(Scope.READ_EMBEDDED_SCENARIOS)
  embeddedStepSource(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.listEmbeddedStepSource(projectId);
  }

  // Literal suffixes before :projectId catch-all routes
  @Post('projects/:projectId/test-cases/search-semantic')
  @RequireScope(Scope.READ_TEST_CASES)
  searchSemantic(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body()
    body: {
      query?: string;
      q?: string;             // backwards-compat alias
      limit?: number;
      tags?: string[];
      // Single values accepted for backwards compatibility; see `toArray`.
      status?: string | string[];
      priority?: string | string[];
      automationTestCoverage?: string | string[];
      folderId?: number;
      metadata?: { key: string; value: string }[];
    },
  ) {
    const query = body.query ?? body.q ?? '';
    return this.service.searchSemantic(projectId, query, body.limit ?? 20, {
      tags: body.tags,
      status: toArray(body.status),
      priority: toArray(body.priority),
      automationTestCoverage: toArray(body.automationTestCoverage),
      folderId: body.folderId,
      metadata: body.metadata,
    });
  }

  @Post('projects/:projectId/test-cases/tags')
  @RequireScope(Scope.WRITE_TEST_CASES)
  applyBulkTags(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: BulkTestCaseTagsDto,
    @Req() req: { user?: User },
  ) {
    return this.service.applyBulkTags(projectId, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Post('projects/:projectId/test-cases/sync-ref-ids')
  @RequireScope(Scope.WRITE_TEST_CASES)
  syncRefIds(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user?: User },
  ) {
    return this.service.syncRefIds(projectId, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Post('projects/:projectId/test-cases/reembed')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  reembedProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.reembedProject(projectId);
  }

  @Post('projects/:projectId/test-cases/embed-missing')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  embedMissing(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.embedMissing(projectId);
  }

  @Post('projects/:projectId/embedded-scenarios')
  @RequireScope(Scope.WRITE_EMBEDDED_SCENARIOS)
  createEmbedded(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.service.createEmbedded(projectId, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Put('folders/:folderId/test-cases/order')
  @RequireScope(Scope.WRITE_TEST_CASES)
  reorderFolderTestCases(
    @Param('folderId', ParseIntPipe) folderId: number,
    @Body() dto: ReorderTestCasesDto,
    @Req() req: { user?: User },
  ) {
    return this.service.reorderFolderTestCases(folderId, dto.orderedIds, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
  }

  @Post('folders/:folderId/test-cases')
  @RequireScope(Scope.WRITE_TEST_CASES)
  create(
    @Param('folderId', ParseIntPipe) folderId: number,
    @Body() dto: CreateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.service.create(folderId, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Post('test-cases/:id/duplicate')
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  duplicate(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DuplicateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.service.duplicate(id, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Get('test-cases/:id/similar')
  @RequireScope(Scope.READ_TEST_CASES, 'TestCase')
  findSimilar(
    @Param('id', ParseIntPipe) id: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    return this.service.findSimilar(id, limit);
  }

  @Get('test-cases/:id')
  @RequireScope(Scope.READ_TEST_CASES, 'TestCase')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Patch('test-cases/:id')
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.service.update(id, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Delete('test-cases/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TEST_CASES, 'TestCase')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @Query('confirm') confirm: string | undefined,
    @Req() req: { user?: User },
  ) {
    return this.service.remove(id, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null }, confirm);
  }

  @Get('test-cases/:id/metadata')
  @RequireScope(Scope.READ_TEST_CASES, 'TestCase')
  getMetadata(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id).then((tc) => tc.metadata);
  }

  @Put('test-cases/:id/metadata')
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  upsertMetadata(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { items: { key: string; value: string }[] },
    @Req() req: { user?: User },
  ) {
    return this.service.upsertMetadata(id, body.items || [], { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Delete('test-cases/:id/metadata/:key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TEST_CASES, 'TestCase')
  deleteMetadataKey(
    @Param('id', ParseIntPipe) id: number,
    @Param('key') key: string,
    @Req() req: { user?: User },
  ) {
    return this.service.deleteMetadataKey(id, key, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Post('test-cases/:testCaseId/tags/:tagId')
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  addTag(
    @Param('testCaseId', ParseIntPipe) testCaseId: number,
    @Param('tagId', ParseIntPipe) tagId: number,
    @Req() req: { user?: User },
  ) {
    return this.service.addTag(testCaseId, tagId, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Delete('test-cases/:testCaseId/tags/:tagId')
  @RequireScope(Scope.WRITE_TEST_CASES, 'TestCase')
  removeTag(
    @Param('testCaseId', ParseIntPipe) testCaseId: number,
    @Param('tagId', ParseIntPipe) tagId: number,
    @Req() req: { user?: User },
  ) {
    return this.service.removeTag(testCaseId, tagId, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }
}
