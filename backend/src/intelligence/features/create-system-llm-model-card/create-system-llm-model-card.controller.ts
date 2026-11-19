import {
  Body,
  Controller,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { CreateLlmModelCardDto } from '../../domain/create-llm-model-card.dto';
import { ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateSystemLlmModelCardUseCase } from './create-system-llm-model-card.use-case';

@ApiExcludeController()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class CreateSystemLlmModelCardController {
  constructor(private readonly operation: CreateSystemLlmModelCardUseCase) {}

  @Post('llm-model-cards')
  @ApiOperation({ operationId: 'AdminLlmModelCardsController_create', summary: undefined })
  create(@Body() dto: CreateLlmModelCardDto) {
    return this.operation.execute({ dto });
  }
}
