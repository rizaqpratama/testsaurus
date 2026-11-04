import { Controller, DefaultValuePipe, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListCucumberScenariosUseCase } from './list-cucumber-scenarios.use-case';

@ApiTags('CucumberImport')
@Controller()
export class ListCucumberScenariosController {
  constructor(private readonly operation: ListCucumberScenariosUseCase) {}

  @Get('cucumber-import/projects/:cucumberProjectId/scenarios')
  @ApiOperation({ operationId: 'CucumberImportController_listScenarios', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES, null, { optional: true, projectIdQueryParam: 'testsaurusProjectId' })
  async listScenarios(
    @Param('cucumberProjectId') cucumberProjectId: string,
    @Req() req: { user?: User },
    @Query('folderId') folderId?: string,
    @Query('search') search?: string,
    @Query('testsaurusProjectId') testsaurusProjectIdRaw?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page = 1,
    @Query('perPage', new DefaultValuePipe(50), ParseIntPipe) perPage = 50,
  ) {
    const testsaurusProjectId = testsaurusProjectIdRaw ? Number(testsaurusProjectIdRaw) : undefined;
    return this.operation.execute({ cucumberProjectId, options: { folderId, page, perPage, search, testsaurusProjectId, userId: req.user?.id } });
  }
}
