import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateGenerationProfileDto } from '../../domain/create-generation-profile.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpdateGenerationProfileUseCase } from './update-generation-profile.use-case';

@ApiTags('GenerationProfiles')
@Controller()
export class UpdateGenerationProfileController {
  constructor(private readonly operation: UpdateGenerationProfileUseCase) {}

  @Patch('generation-profiles/:id')
  @ApiOperation({ operationId: 'GenerationProfilesController_update', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES, 'GenerationProfile')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGenerationProfileDto,
  ) {
    return this.operation.execute({ id, dto });
  }
}
