import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Delete, Param, ParseIntPipe, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { RemoveProjectMemberUseCase } from './remove-project-member.use-case';

@ApiTags('Users')
@Controller()
export class RemoveProjectMemberController {
  constructor(private readonly operation: RemoveProjectMemberUseCase) {}

  @Delete('projects/:projectId/members/:userId')
  @ApiOperation({ operationId: 'UsersController_removeProjectMember', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  removeProjectMember(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.operation.execute({ projectId, userId });
  }
}
