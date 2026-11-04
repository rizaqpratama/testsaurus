import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req
} from '@nestjs/common';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { CreateTestCaseDto } from './dto/create-test-case.dto';
import { DuplicateTestCaseDto } from './dto/duplicate-test-case.dto';
import { GherkinIssuesQueryDto } from './dto/gherkin-issues-query.dto';
import { TestCaseQueryDto } from './dto/test-case-query.dto';
import { UpdateTestCaseDto } from './dto/update-test-case.dto';
import { TestCasesService } from './test-cases.service';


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

  @Get('projects/:projectId/test-cases/gherkin-issues')
  @RequireScope(Scope.READ_TEST_CASES)
  scanGherkinIssues(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: GherkinIssuesQueryDto,
  ) {
    return this.service.scanGherkinIssues(projectId, query);
  }

  @Get('projects/:projectId/embedded-scenarios')
  @RequireScope(Scope.READ_EMBEDDED_SCENARIOS)
  findEmbedded(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.service.search({ ...query, projectId, isEmbedded: true }, null);
  }

  // Literal suffixes before :projectId catch-all routes

  @Post('projects/:projectId/embedded-scenarios')
  @RequireScope(Scope.WRITE_EMBEDDED_SCENARIOS)
  createEmbedded(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.service.createEmbedded(projectId, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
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
  remove(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    return this.service.remove(id, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Get('test-cases/:id/metadata')
  @RequireScope(Scope.READ_TEST_CASES, 'TestCase')
  getMetadata(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id).then((tc) => tc.metadata);
  }

}
