import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Req,
  Res,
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
import type { Response } from 'express';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { StreamAiChatMessageUseCase } from './stream-ai-chat-message.use-case';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class StreamAiChatMessageController {
  constructor(private readonly operation: StreamAiChatMessageUseCase) {}

  @Post('ai/sessions/:id/messages/stream')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @HttpCode(200)
  @ApiOperation({ operationId: 'AiChatController_streamMessage', summary: 'Send a message and stream the AI response (SSE)' })
  @ApiParam({ name: 'id', type: Number, description: 'Session ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'Message content' },
        context: {
          type: 'object',
          properties: {
            testCaseId: { type: 'number', description: 'Optional linked test case ID' },
            pathname: { type: 'string', description: 'Optional current page path' },
          },
        },
      },
      required: ['content'],
    },
  })
  @ApiResponse({ status: 200, description: 'Stream initiated (SSE)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  async streamMessage(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @Body() body: { content: string; context?: { testCaseId?: number; pathname?: string } },
    @Res() res: Response,
  ): Promise<void> {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const write = (eventType: string, data: unknown, error?: string) => {
      const envelope = {
        data,
        meta: {
          timestamp: new Date().toISOString(),
          lane: 'ai_chat_stream',
          eventType,
        },
        ...(error ? { error } : {}),
      };
      res.write(`event: ${eventType}\ndata: ${JSON.stringify(envelope)}\n\n`);
    };

    try {
      for await (const event of this.operation.execute({ sessionId: id, userId: req.user.id, content: body.content, context: body.context })) {
        write(event.type, event.data);
        if (typeof (res as any).flush === 'function') (res as any).flush();
      }
    } catch (err: any) {
      write('error', { message: err?.message ?? 'Stream error' }, err?.message ?? 'Stream error');
    } finally {
      res.end();
    }
  }
}
