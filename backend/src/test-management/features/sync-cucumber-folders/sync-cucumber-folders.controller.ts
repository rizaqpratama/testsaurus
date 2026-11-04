import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { SyncCucumberFoldersUseCase } from './sync-cucumber-folders.use-case';
import { SyncFolderStructureDto } from './sync-folder-structure.dto';

@ApiTags('CucumberImport')
@Controller()
export class SyncCucumberFoldersController {
  constructor(private readonly operation: SyncCucumberFoldersUseCase) {}

  @Post('projects/:projectId/cucumber-import/sync-folders')
  @ApiOperation({ operationId: 'CucumberImportController_syncFolderStructure', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  syncFolderStructure(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: SyncFolderStructureDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ testsaurusProjectId: projectId, body, userId: req.user?.id });
  }
}
