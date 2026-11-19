import {
  Controller,
  Delete,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeleteSystemLlmModelCardUseCase } from './delete-system-llm-model-card.use-case';

@ApiExcludeController()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class DeleteSystemLlmModelCardController {
  constructor(private readonly operation: DeleteSystemLlmModelCardUseCase) {}

  @Delete('llm-model-cards/:id')
  @ApiOperation({ operationId: 'AdminLlmModelCardsController_remove', summary: undefined })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
