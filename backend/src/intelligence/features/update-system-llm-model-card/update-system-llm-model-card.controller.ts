import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { UpdateLlmModelCardDto } from '../../domain/update-llm-model-card.dto';
import { ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpdateSystemLlmModelCardUseCase } from './update-system-llm-model-card.use-case';

@ApiExcludeController()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class UpdateSystemLlmModelCardController {
  constructor(private readonly operation: UpdateSystemLlmModelCardUseCase) {}

  @Patch('llm-model-cards/:id')
  @ApiOperation({ operationId: 'AdminLlmModelCardsController_update', summary: undefined })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateLlmModelCardDto) {
    return this.operation.execute({ id, dto });
  }
}
