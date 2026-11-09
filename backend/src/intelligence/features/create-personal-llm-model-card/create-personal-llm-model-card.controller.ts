import {
  Body,
  Controller,
  Post,
  Req,
} from '@nestjs/common';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { CreatePersonalLlmModelCardDto } from '../../domain/create-llm-model-card.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreatePersonalLlmModelCardUseCase } from './create-personal-llm-model-card.use-case';

@ApiTags('UserLlmModelCards')
@Controller('users/me/llm-model-cards')
export class CreatePersonalLlmModelCardController {
  constructor(private readonly operation: CreatePersonalLlmModelCardUseCase) {}

  @Post()
  @ApiOperation({ operationId: 'UserLlmModelCardsController_create', summary: undefined })
  create(@Req() req: { user: User }, @Body() dto: CreatePersonalLlmModelCardDto) {
    return this.operation.execute({ userId: req.user.id, dto });
  }
}
