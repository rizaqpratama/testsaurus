import {
  Body,
  Controller,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';
import { ListProviderModelsDto } from './list-provider-models.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListLlmProviderModelsUseCase } from './list-llm-provider-models.use-case';

@ApiTags('LlmModelCardsCatalog')
@Controller()
export class ListLlmProviderModelsController {
  constructor(private readonly operation: ListLlmProviderModelsUseCase) {}

  /**
   * Live model list for the picker, fetched from the provider itself so the UI
   * never has to ship a hardcoded catalog. POST because the body may carry an
   * API key the user has typed but not yet saved.
   */
  @Post('ai/llm-model-cards/available-models')
  @ApiOperation({ operationId: 'LlmModelCardsCatalogController_listProviderModels', summary: undefined })
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { ttl: 60000, limit: 30 } })
  listProviderModels(@Req() req: { user: User }, @Body() dto: ListProviderModelsDto) {
    return this.operation.execute({ provider: dto.provider, opts: {
      apiKey: dto.apiKey,
      modelCardId: dto.modelCardId,
      userId: req.user.id,
    } });
  }
}
