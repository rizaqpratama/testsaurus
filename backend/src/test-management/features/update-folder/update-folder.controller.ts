import { Body, Controller, Param, ParseIntPipe, Patch, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateFolderDto } from './update-folder.dto';
import { UpdateFolderUseCase } from './update-folder.use-case';

@ApiTags('Folders')
@Controller('projects/:projectId/folders')
export class UpdateFolderController {
  constructor(private readonly operation: UpdateFolderUseCase) {}

  @Patch(':id')
  @ApiOperation({ operationId: 'FoldersController_update', summary: undefined })
  @RequireScope(Scope.WRITE_FOLDERS)
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFolderDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ projectId, id, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
