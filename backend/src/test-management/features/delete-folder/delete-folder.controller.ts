import { Controller, Delete, HttpCode, HttpStatus, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { DeleteFolderUseCase } from './delete-folder.use-case';

@ApiTags('Folders')
@Controller('projects/:projectId/folders')
export class DeleteFolderController {
  constructor(private readonly operation: DeleteFolderUseCase) {}

  @Delete(':id')
  @ApiOperation({ operationId: 'FoldersController_remove', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_FOLDERS)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query('confirm') confirm: string | undefined,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ projectId, id, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null }, confirm });
  }
}
