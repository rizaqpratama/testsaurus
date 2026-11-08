import {
  Controller,
  Delete,
  Param,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeletePersonalLlmModelCardUseCase } from './delete-personal-llm-model-card.use-case';

@ApiTags('UserLlmModelCards')
@Controller('users/me/llm-model-cards')
export class DeletePersonalLlmModelCardController {
  constructor(private readonly operation: DeletePersonalLlmModelCardUseCase) {}

  @Delete(':id')
  @ApiOperation({ operationId: 'UserLlmModelCardsController_remove', summary: undefined })
  remove(@Req() req: { user: User }, @Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id, userId: req.user.id });
  }
}
