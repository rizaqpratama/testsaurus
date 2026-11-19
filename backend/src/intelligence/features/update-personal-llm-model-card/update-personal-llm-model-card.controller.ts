import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  Req,
} from '@nestjs/common';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { UpdateLlmModelCardDto } from '../../domain/update-llm-model-card.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpdatePersonalLlmModelCardUseCase } from './update-personal-llm-model-card.use-case';

@ApiTags('UserLlmModelCards')
@Controller('users/me/llm-model-cards')
export class UpdatePersonalLlmModelCardController {
  constructor(private readonly operation: UpdatePersonalLlmModelCardUseCase) {}

  @Patch(':id')
  @ApiOperation({ operationId: 'UserLlmModelCardsController_update', summary: undefined })
  update(
    @Req() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLlmModelCardDto,
  ) {
    return this.operation.execute({ id, userId: req.user.id, dto });
  }
}
