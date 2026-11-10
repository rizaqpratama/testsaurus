import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetFolderDeleteImpactUseCase } from './get-folder-delete-impact.use-case';

@ApiTags('Folders')
@Controller('projects/:projectId/folders')
export class GetFolderDeleteImpactController {
  constructor(private readonly operation: GetFolderDeleteImpactUseCase) {}

  @Get(':id/delete-impact')
  @ApiOperation({ operationId: 'FoldersController_deleteImpact', summary: undefined })
  @RequireScope(Scope.DELETE_FOLDERS)
  deleteImpact(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.operation.execute({ projectId, id });
  }
}
