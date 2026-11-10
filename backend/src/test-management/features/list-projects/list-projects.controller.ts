import { Controller, Get, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';

import { ListProjectsUseCase } from './list-projects.use-case';

@ApiTags('Projects')
@Controller('projects')
export class ListProjectsController {
  constructor(private readonly operation: ListProjectsUseCase) {}

  @Get()
  @ApiOperation({ operationId: 'ProjectsController_findAll', summary: undefined })
  findAll(@Req() req: { user: User }) {
    return this.operation.execute({ user: req.user });
  }
}
