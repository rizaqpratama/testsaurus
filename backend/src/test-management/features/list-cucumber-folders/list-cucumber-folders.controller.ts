import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListCucumberFoldersUseCase } from './list-cucumber-folders.use-case';

@ApiTags('CucumberImport')
@Controller()
export class ListCucumberFoldersController {
  constructor(private readonly operation: ListCucumberFoldersUseCase) {}

  @Get('cucumber-import/projects/:cucumberProjectId/folders')
  @ApiOperation({ operationId: 'CucumberImportController_listFolders', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES, null, { optional: true, projectIdQueryParam: 'testsaurusProjectId' })
  async listFolders(
    @Param('cucumberProjectId') cucumberProjectId: string,
    @Req() req: { user?: User },
    @Query('parentFolderId') parentFolderId?: string,
    @Query('testsaurusProjectId') testsaurusProjectIdRaw?: string,
  ) {
    const testsaurusProjectId = testsaurusProjectIdRaw ? Number(testsaurusProjectIdRaw) : undefined;
    return this.operation.execute({ cucumberProjectId, parentFolderId, testsaurusProjectId, userId: req.user?.id });
  }
}
