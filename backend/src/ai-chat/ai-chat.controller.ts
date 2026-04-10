import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Req,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AiChatService } from './ai-chat.service';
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

  @Delete('ai/sessions/:id')
  @RequireScope(Scope.READ_TEST_CASES, 'AiChatSession')
  deleteSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.service.deleteSession(id, req.user.id);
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
}
