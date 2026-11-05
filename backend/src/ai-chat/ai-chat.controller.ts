import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiOAuth2, ApiOperation, ApiParam, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { UserThrottlerGuard } from '../identity/public/user-throttler.guard';
import { AiChatService } from './ai-chat.service';
import { PatchAiChatSessionDto } from './dto/patch-ai-chat-session.dto';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class AiChatController {
  constructor(private readonly service: AiChatService) {}

  @Post('projects/:projectId/ai/sessions')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ summary: 'Create a new AI chat session' })
  @ApiParam({ name: 'projectId', type: Number, description: 'Project ID' })
  @ApiResponse({ status: 201, description: 'Session created successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  createSession(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.service.createSession(projectId, req.user.id);
  }

  @Post('projects/:projectId/ai/generate-from-jira-subgraph')
  @RequireScope([Scope.AI_CHAT, Scope.WRITE_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.WRITE_TEST_CASES])
  @ApiOperation({ summary: 'Generate test case proposals from Jira using chat Jira subgraph (non-SSE)' })
  @ApiParam({ name: 'projectId', type: Number, description: 'Project ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        ticketId: { type: 'string', description: 'Jira ticket ID (e.g., PROJ-123)' },
        folderId: { type: 'number', description: 'Optional target folder ID' },
        profileId: { type: 'number', description: 'Optional generation profile ID' },
      },
      required: ['ticketId'],
    },
  })
  @ApiResponse({ status: 201, description: 'Generated proposals and quality payload' })
  generateFromJiraSubgraph(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
    @Body() body: { ticketId: string; folderId?: number; profileId?: number },
  ) {
    return this.service.generateFromJiraSubgraph(projectId, req.user.id, body);
  }

  @Get('projects/:projectId/ai/sessions')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ summary: 'List all AI chat sessions for a project' })
  @ApiParam({ name: 'projectId', type: Number, description: 'Project ID' })
  @ApiResponse({ status: 200, description: 'Sessions retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  listSessions(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.service.listSessions(projectId, req.user.id);
  }

  @Get('ai/sessions/:id')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ summary: 'Get a specific AI chat session' })
  @ApiParam({ name: 'id', type: Number, description: 'Session ID' })
  @ApiResponse({ status: 200, description: 'Session retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  getSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.service.getSession(id, req.user.id);
  }

  @Patch('ai/sessions/:id')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ summary: 'Update an AI chat session (rename, archive, etc.)' })
  @ApiParam({ name: 'id', type: Number, description: 'Session ID' })
  @ApiResponse({ status: 200, description: 'Session updated successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  patchSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @Body() body: PatchAiChatSessionDto,
  ) {
    return this.service.patchSession(id, req.user.id, body);
  }

  @Delete('ai/sessions/:id')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ summary: 'Delete an AI chat session' })
  @ApiParam({ name: 'id', type: Number, description: 'Session ID' })
  @ApiResponse({ status: 200, description: 'Session deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  deleteSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.service.deleteSession(id, req.user.id);
  }

  @Post('ai/sessions/:id/messages/stream')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a message and stream the AI response (SSE)' })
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
      for await (const event of this.service.sendMessageStream(id, req.user.id, body.content, body.context)) {
        write(event.type, event.data);
        if (typeof (res as any).flush === 'function') (res as any).flush();
      }
    } catch (err: any) {
      write('error', { message: err?.message ?? 'Stream error' }, err?.message ?? 'Stream error');
    } finally {
      res.end();
    }
  }

  @Patch('ai/messages/:id/feedback')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatMessage')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ summary: 'Submit feedback on an AI message (thumbs up/down)' })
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
    return this.service.submitFeedback(id, req.user.id, body.rating);
  }

  @Post('ai/messages/:id/regenerate')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatMessage')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ summary: 'Regenerate an AI message response' })
  @ApiParam({ name: 'id', type: Number, description: 'Message ID' })
  @ApiResponse({ status: 200, description: 'Message regenerated successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Message not found' })
  regenerateMessage(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.service.regenerateMessage(id, req.user.id);
  }

  @Post('ai/sessions/:id/resume')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @HttpCode(200)
  @ApiOperation({ summary: 'Resume a paused session after human approval/rejection (SSE)' })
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
      for await (const event of this.service.resumeMessageStream(id, req.user.id, body.decision)) {
        write(event.type, event.data);
        if (typeof (res as any).flush === 'function') (res as any).flush();
      }
    } catch (err: any) {
      write('error', { message: err?.message ?? 'Resume stream error' }, err?.message ?? 'Resume stream error');
    } finally {
      res.end();
    }
  }

  @Get('ai/sessions/:id/context-files')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  listContextFiles(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.service.listContextFiles(id, req.user.id);
  }

  @Post('ai/sessions/:id/context-files')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  uploadContextFile(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.uploadContextFile(id, req.user.id, file);
  }

  @Post('ai/sessions/:id/context-files/:fileId/promote')
  @RequireScope([Scope.AI_CHAT, Scope.WRITE_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.WRITE_TEST_CASES])
  promoteContextFile(
    @Param('id', ParseIntPipe) id: number,
    @Param('fileId', ParseIntPipe) fileId: number,
    @Req() req: { user: User },
    @Body() body: { name?: string; description?: string },
  ) {
    return this.service.promoteContextFile(id, fileId, req.user.id, body);
  }

  @Delete('ai/sessions/:id/context-files/:fileId')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @HttpCode(204)
  async deleteContextFile(
    @Param('id', ParseIntPipe) id: number,
    @Param('fileId', ParseIntPipe) fileId: number,
    @Req() req: { user: User },
  ) {
    await this.service.deleteContextFile(id, fileId, req.user.id);
  }
}
