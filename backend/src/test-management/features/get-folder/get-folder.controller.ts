import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { GetFolderUseCase } from './get-folder.use-case';

@ApiTags('Folders')
@Controller('projects/:projectId/folders')
export class GetFolderController {
  constructor(private readonly operation: GetFolderUseCase) {}

  @Get(':id')
  @ApiOperation({ operationId: 'FoldersController_findOne', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  findOne(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.operation.execute({ projectId, id });
  }
}
