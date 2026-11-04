import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { SearchTestCasesUseCase } from './search-test-cases.use-case';
import { TestCaseQueryDto } from './test-case-query.dto';

@ApiTags('TestCases')
@Controller()
export class SearchTestCasesController {
  constructor(private readonly operation: SearchTestCasesUseCase) {}

  @Get('test-cases')
  @ApiOperation({ operationId: 'TestCasesController_search', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES, null, { optional: true })
  search(@Query() query: TestCaseQueryDto, @Req() req: { user: User }) {
    return this.operation.execute({ query, user: req.user });
  }

  @Get('projects/:projectId/test-cases')
  @ApiOperation({ operationId: 'TestCasesController_findByProject', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  findByProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.operation.execute({ query: { ...query, projectId }, user: null });
  }

  @Get('folders/:folderId/test-cases')
  @ApiOperation({ operationId: 'TestCasesController_findByFolder', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  findByFolder(
    @Param('folderId', ParseIntPipe) folderId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.operation.execute({ query: { ...query, folderId }, user: null });
  }

  @Get('projects/:projectId/embedded-scenarios')
  @ApiOperation({ operationId: 'TestCasesController_findEmbedded', summary: undefined })
  @RequireScope(Scope.READ_EMBEDDED_SCENARIOS)
  findEmbedded(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.operation.execute({ query: { ...query, projectId, isEmbedded: true }, user: null });
  }
}
