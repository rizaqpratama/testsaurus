import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { SuperAdminGuard } from '../identity/public/super-admin.guard';
import { LlmModelCardsService } from './llm-model-cards.service';
import { CreateLlmModelCardDto } from './dto/create-llm-model-card.dto';
import { UpdateLlmModelCardDto } from './dto/update-llm-model-card.dto';
import { SetPlatformDefaultDto } from './dto/set-platform-default.dto';
import { ApiExcludeController } from '@nestjs/swagger';

@ApiExcludeController()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class AdminLlmModelCardsController {
  constructor(private readonly cards: LlmModelCardsService) {}

  @Get('llm-model-cards')
  listSystem() {
    return this.cards.listAllSystemForAdminPublic();
  }

  @Post('llm-model-cards')
  create(@Body() dto: CreateLlmModelCardDto) {
    return this.cards.createSystemCard(dto);
  }

  @Patch('llm-model-cards/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateLlmModelCardDto) {
    return this.cards.updateSystemCard(id, dto);
  }

  @Delete('llm-model-cards/:id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.cards.deleteSystemCard(id);
  }

  @Put('llm-platform-settings')
  setDefault(@Body() dto: SetPlatformDefaultDto) {
    return this.cards.setPlatformDefault(dto.defaultSystemModelCardId);
  }
}
