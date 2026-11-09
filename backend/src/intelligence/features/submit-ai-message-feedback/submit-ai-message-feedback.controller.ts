import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOAuth2,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';
import { SubmitAiMessageFeedbackUseCase } from './submit-ai-message-feedback.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class SubmitAiMessageFeedbackController {
  constructor(private readonly operation: SubmitAiMessageFeedbackUseCase) {}

  @Patch('ai/messages/:id/feedback')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatMessage')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ operationId: 'AiChatController_submitFeedback', summary: 'Submit feedback on an AI message (thumbs up/down)' })
  @ApiParam({ name: 'id', type: Number, description: 'Message ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        rating: { type: 'string', enum: ['thumbs_up', 'thumbs_down'], description: 'Feedback rating' },
      },
      required: ['rating'],
    },
  })
  @ApiResponse({ status: 200, description: 'Feedback submitted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Message not found' })
  submitFeedback(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @Body() body: { rating: 'thumbs_up' | 'thumbs_down' },
  ) {
    return this.operation.execute({ messageId: id, userId: req.user.id, rating: body.rating });
  }
}
