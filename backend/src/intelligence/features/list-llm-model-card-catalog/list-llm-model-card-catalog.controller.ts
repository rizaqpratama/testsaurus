import { Controller, Get, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListLlmModelCardCatalogUseCase } from './list-llm-model-card-catalog.use-case';

@ApiTags('LlmModelCardsCatalog')
@Controller()
export class ListLlmModelCardCatalogController {
  constructor(private readonly operation: ListLlmModelCardCatalogUseCase) {}

  @Get('ai/llm-model-cards')
  @ApiOperation({ operationId: 'LlmModelCardsCatalogController_listCatalog', summary: undefined })
  listCatalog(@Req() req: { user: User }) {
    return this.operation.execute({ userId: req.user.id });
  }
}
