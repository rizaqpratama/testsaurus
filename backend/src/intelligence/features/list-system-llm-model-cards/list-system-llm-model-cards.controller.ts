import { Controller, Get, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListSystemLlmModelCardsUseCase } from './list-system-llm-model-cards.use-case';

@ApiExcludeController()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class ListSystemLlmModelCardsController {
  constructor(private readonly operation: ListSystemLlmModelCardsUseCase) {}

  @Get('llm-model-cards')
  @ApiOperation({ operationId: 'AdminLlmModelCardsController_listSystem', summary: undefined })
  listSystem() {
    return this.operation.execute({});
  }
}
