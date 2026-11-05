import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { UserThrottlerGuard } from '../identity/public/user-throttler.guard';
import { LlmModelCardsService } from './llm-model-cards.service';
import { LlmProviderModelsService } from './llm-provider-models.service';
import { ListProviderModelsDto } from './dto/list-provider-models.dto';

@Controller()
export class LlmModelCardsCatalogController {
  constructor(
    private readonly cards: LlmModelCardsService,
    private readonly providerModels: LlmProviderModelsService,
  ) {}

  @Get('ai/llm-model-cards')
  listCatalog(@Req() req: { user: User }) {
    return this.cards.listCatalogForPicker(req.user.id);
  }

  /**
   * Live model list for the picker, fetched from the provider itself so the UI
   * never has to ship a hardcoded catalog. POST because the body may carry an
   * API key the user has typed but not yet saved.
   */
  @Post('ai/llm-model-cards/available-models')
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { ttl: 60000, limit: 30 } })
  listProviderModels(@Req() req: { user: User }, @Body() dto: ListProviderModelsDto) {
    return this.providerModels.listForRequest(dto.provider, {
      apiKey: dto.apiKey,
      modelCardId: dto.modelCardId,
      userId: req.user.id,
    });
  }
}
