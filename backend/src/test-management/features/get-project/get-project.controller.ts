import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { GetProjectUseCase } from './get-project.use-case';

@ApiTags('Projects')
@Controller('projects')
export class GetProjectController {
  constructor(private readonly operation: GetProjectUseCase) {}

  @Get(':id')
  @ApiOperation({ operationId: 'ProjectsController_findOne', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
