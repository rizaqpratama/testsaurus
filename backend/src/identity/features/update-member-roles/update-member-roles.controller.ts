import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Patch, Body, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { UpdateMemberRolesUseCase } from './update-member-roles.use-case';

@ApiTags('Users')
@Controller()
export class UpdateMemberRolesController {
  constructor(private readonly operation: UpdateMemberRolesUseCase) {}

  @Patch('projects/:projectId/members/:userId')
  @ApiOperation({ operationId: 'UsersController_updateMemberRoles', summary: undefined })
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  updateMemberRoles(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Body('roleIds') roleIds: number[],
  ) {
    return this.operation.execute({ projectId, userId, roleIds });
  }
}
