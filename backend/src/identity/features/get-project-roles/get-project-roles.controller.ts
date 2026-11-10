import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Get, Param, ParseIntPipe, Req } from '@nestjs/common';
import { RequireScope } from '../../public/require-scope.decorator';
import { ALL_SCOPES } from '../../public/scopes';
import { IdentityPrincipal as User } from '../../public/identity.types';
import { GetProjectRolesUseCase } from './get-project-roles.use-case';

@ApiTags('Users')
@Controller()
export class GetProjectRolesController {
  constructor(private readonly operation: GetProjectRolesUseCase) {}

  @Get('projects/:projectId/members/me')
  @ApiOperation({ operationId: 'UsersController_getMyProjectRoles', summary: undefined })
  @RequireScope(ALL_SCOPES)
  getMyProjectRoles(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.operation.execute({ userId: req.user.id, projectId });
  }
}
