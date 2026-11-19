import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListGenerationProfilesUseCase } from './list-generation-profiles.use-case';

@ApiTags('GenerationProfiles')
@Controller()
export class ListGenerationProfilesController {
  constructor(private readonly operation: ListGenerationProfilesUseCase) {}

  @Get('projects/:projectId/generation-profiles')
  @ApiOperation({ operationId: 'GenerationProfilesController_findByProject', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  findByProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
