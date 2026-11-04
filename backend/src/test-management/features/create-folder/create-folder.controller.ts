import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateFolderDto } from './create-folder.dto';
import { CreateFolderUseCase } from './create-folder.use-case';

@ApiTags('Folders')
@Controller('projects/:projectId/folders')
export class CreateFolderController {
  constructor(private readonly operation: CreateFolderUseCase) {}

  @Post()
  @ApiOperation({ operationId: 'FoldersController_create', summary: undefined })
  @RequireScope(Scope.WRITE_FOLDERS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateFolderDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ projectId, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
