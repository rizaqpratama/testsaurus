import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Req,
  Res,
  ParseIntPipe,
  HttpCode,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AiChatService } from './ai-chat.service';
import { PatchAiChatSessionDto } from './dto/patch-ai-chat-session.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { User } from '../users/user.entity';
import { UserThrottlerGuard } from '../common/guards/user-throttler.guard';

@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class AiChatController {
  constructor(private readonly service: AiChatService) {}

  @Post('projects/:projectId/ai/sessions')
  @RequireScope(Scope.READ_TEST_CASES)
  createSession(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.service.createSession(projectId, req.user.id);
  }

  @Get('projects/:projectId/ai/sessions')
  @RequireScope(Scope.READ_TEST_CASES)
  listSessions(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.service.listSessions(projectId, req.user.id);
  }

  @Get('ai/sessions/:id')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatSession')
  getSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.service.getSession(id, req.user.id);
  }

  @Patch('ai/sessions/:id')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatSession')
  patchSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @Body() body: PatchAiChatSessionDto,
  ) {
    return this.service.patchSession(id, req.user.id, body);
  }

  @Delete('ai/sessions/:id')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatSession')
  deleteSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.service.deleteSession(id, req.user.id);
  }

  @Post('ai/sessions/:id/messages/stream')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatSession')
  @HttpCode(200)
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

    const write = (eventType: string, data: unknown) => {
      res.write(`event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      for await (const event of this.service.sendMessageStream(id, req.user.id, body.content, body.context)) {
        write(event.type, event.data);
        if (typeof (res as any).flush === 'function') (res as any).flush();
      }
    } catch (err: any) {
      write('error', { message: err?.message ?? 'Stream error' });
    } finally {
      res.end();
    }
  }

  @Post('ai/sessions/:id/messages')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatSession')
  sendMessage(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @Body() body: { content: string; context?: { testCaseId?: number; pathname?: string } },
  ) {
    return this.service.sendMessage(id, req.user.id, body.content, body.context);
  }

  @Patch('ai/messages/:id/feedback')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatMessage')
  submitFeedback(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @Body() body: { rating: 'thumbs_up' | 'thumbs_down' },
  ) {
    return this.service.submitFeedback(id, req.user.id, body.rating);
  }

  @Post('ai/messages/:id/regenerate')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatMessage')
  regenerateMessage(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.service.regenerateMessage(id, req.user.id);
  }

  @Post('ai/sessions/:id/resume')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatSession')
  @HttpCode(200)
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

    const write = (eventType: string, data: unknown) => {
      res.write(`event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      for await (const event of this.service.resumeMessageStream(id, req.user.id, body.decision)) {
        write(event.type, event.data);
        if (typeof (res as any).flush === 'function') (res as any).flush();
      }
    } catch (err: any) {
      write('error', { message: err?.message ?? 'Resume stream error' });
    } finally {
      res.end();
    }
  }
}
