import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Post, Body, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { AddProjectMemberUseCase } from './add-project-member.use-case';

@ApiTags('Users')
@Controller()
export class AddProjectMemberController {
  constructor(private readonly operation: AddProjectMemberUseCase) {}

  @Post('projects/:projectId/members')
  @ApiOperation({ operationId: 'UsersController_addProjectMember', summary: undefined })
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  addProjectMember(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body('userId') userId: number,
    @Body('roleIds') roleIds: number[],
  ) {
    return this.operation.execute({ projectId, userId, roleIds });
  }
}
