import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeleteGenerationProfileUseCase } from './delete-generation-profile.use-case';

@ApiTags('GenerationProfiles')
@Controller()
export class DeleteGenerationProfileController {
  constructor(private readonly operation: DeleteGenerationProfileUseCase) {}

  @Delete('generation-profiles/:id')
  @ApiOperation({ operationId: 'GenerationProfilesController_remove', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_CASES, 'GenerationProfile')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
