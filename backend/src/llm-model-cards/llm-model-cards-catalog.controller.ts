import { Controller, Get, Req } from '@nestjs/common';
import { User } from '../users/user.entity';
import { LlmModelCardsService } from './llm-model-cards.service';

@Controller()
export class LlmModelCardsCatalogController {
  constructor(private readonly cards: LlmModelCardsService) {}

  @Get('ai/llm-model-cards')
  listCatalog(@Req() req: { user: User }) {
    return this.cards.listCatalogForPicker(req.user.id);
  }
}
