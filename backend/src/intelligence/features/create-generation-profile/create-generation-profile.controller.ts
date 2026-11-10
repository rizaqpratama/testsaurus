import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateGenerationProfileDto } from '../../domain/create-generation-profile.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateGenerationProfileUseCase } from './create-generation-profile.use-case';

@ApiTags('GenerationProfiles')
@Controller()
export class CreateGenerationProfileController {
  constructor(private readonly operation: CreateGenerationProfileUseCase) {}

  @Post('projects/:projectId/generation-profiles')
  @ApiOperation({ operationId: 'GenerationProfilesController_create', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateGenerationProfileDto,
  ) {
    return this.operation.execute({ projectId, dto });
  }
}
