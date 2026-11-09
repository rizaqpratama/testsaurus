import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetGenerationProfileUseCase } from './get-generation-profile.use-case';

@ApiTags('GenerationProfiles')
@Controller()
export class GetGenerationProfileController {
  constructor(private readonly operation: GetGenerationProfileUseCase) {}

  @Get('generation-profiles/:id')
  @ApiOperation({ operationId: 'GenerationProfilesController_findOne', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES, 'GenerationProfile')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
