import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { ListProjectMembersUseCase } from './list-project-members.use-case';

@ApiTags('Users')
@Controller()
export class ListProjectMembersController {
  constructor(private readonly operation: ListProjectMembersUseCase) {}

  @Get('projects/:projectId/members')
  @ApiOperation({ operationId: 'UsersController_getProjectMembers', summary: undefined })
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  getProjectMembers(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
