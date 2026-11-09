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
import { ResumeAiChatSessionUseCase } from './resume-ai-chat-session.use-case';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class ResumeAiChatSessionController {
  constructor(private readonly operation: ResumeAiChatSessionUseCase) {}

  @Post('ai/sessions/:id/resume')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @HttpCode(200)
  @ApiOperation({ operationId: 'AiChatController_resumeSession', summary: 'Resume a paused session after human approval/rejection (SSE)' })
  @ApiParam({ name: 'id', type: Number, description: 'Session ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        decision: { type: 'string', enum: ['approved', 'rejected'], description: 'Human decision' },
      },
      required: ['decision'],
    },
  })
  @ApiResponse({ status: 200, description: 'Resume stream initiated (SSE)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  async resumeSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @Body() body: { decision: 'approved' | 'rejected' },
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
      for await (const event of this.operation.execute({ sessionId: id, userId: req.user.id, decision: body.decision })) {
        write(event.type, event.data);
        if (typeof (res as any).flush === 'function') (res as any).flush();
      }
    } catch (err: any) {
      write('error', { message: err?.message ?? 'Resume stream error' }, err?.message ?? 'Resume stream error');
    } finally {
      res.end();
    }
  }
}
