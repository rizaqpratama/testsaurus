import { Controller, Get, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListPersonalLlmModelCardsUseCase } from './list-personal-llm-model-cards.use-case';

@ApiTags('UserLlmModelCards')
@Controller('users/me/llm-model-cards')
export class ListPersonalLlmModelCardsController {
  constructor(private readonly operation: ListPersonalLlmModelCardsUseCase) {}

  @Get()
  @ApiOperation({ operationId: 'UserLlmModelCardsController_list', summary: undefined })
  list(@Req() req: { user: User }) {
    return this.operation.execute({ userId: req.user.id });
  }
}
