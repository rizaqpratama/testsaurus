import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { LlmModelCardsService } from './llm-model-cards.service';
import { CreatePersonalLlmModelCardDto } from './dto/create-llm-model-card.dto';
import { UpdateLlmModelCardDto } from './dto/update-llm-model-card.dto';

@Controller('users/me/llm-model-cards')
export class UserLlmModelCardsController {
  constructor(private readonly cards: LlmModelCardsService) {}

  @Get()
  list(@Req() req: { user: User }) {
    return this.cards.listPersonalForUser(req.user.id);
  }

  @Post()
  create(@Req() req: { user: User }, @Body() dto: CreatePersonalLlmModelCardDto) {
    return this.cards.createPersonalCard(req.user.id, dto);
  }

  @Patch(':id')
  update(
    @Req() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLlmModelCardDto,
  ) {
    return this.cards.updatePersonalCard(id, req.user.id, dto);
  }

  @Delete(':id')
  remove(@Req() req: { user: User }, @Param('id', ParseIntPipe) id: number) {
    return this.cards.deletePersonalCard(id, req.user.id);
  }
}
