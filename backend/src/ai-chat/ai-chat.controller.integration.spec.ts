import { Test, TestingModule } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiChatController } from './ai-chat.controller';
import { AiChatService } from './ai-chat.service';
import { UserThrottlerGuard } from '../identity/public/user-throttler.guard';
import { ProjectScopeGuard } from '../identity/public/project-scope.guard';
import { AuthGuard } from '../identity/public/auth.guard';
import { ApiKeyGuard } from '../identity/public/api-key.guard';

function makeSseResponse() {
  const writes: string[] = [];
  const headers = new Map<string, string>();
  let ended = false;

  return {
    writes,
    headers,
    get ended() {
      return ended;
    },
    setHeader: (key: string, value: string) => headers.set(key, value),
    flushHeaders: () => undefined,
    flush: () => undefined,
    write: (chunk: string) => {
      writes.push(chunk);
      return true;
    },
    end: () => {
      ended = true;
    },
  } as any;
}

function parseSseWrites(writes: string[]) {
  return writes.map((chunk) => {
    const lines = chunk.trim().split('\n');
    const eventType = lines[0].replace('event: ', '').trim();
    const dataJson = lines[1].replace('data: ', '').trim();
    return { eventType, envelope: JSON.parse(dataJson) as Record<string, any> };
  });
}

describe('AiChatController SSE integration', () => {
  let controller: AiChatController;
  const service = {
    sendMessageStream: vi.fn(),
    resumeMessageStream: vi.fn(),
  } as any;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleBuilder = Test.createTestingModule({
      controllers: [AiChatController],
      providers: [{ provide: AiChatService, useValue: service }],
    });
    moduleBuilder.overrideGuard(UserThrottlerGuard).useValue({ canActivate: vi.fn().mockReturnValue(true) });
    moduleBuilder.overrideGuard(ProjectScopeGuard).useValue({ canActivate: vi.fn().mockReturnValue(true) });
    moduleBuilder.overrideGuard(AuthGuard).useValue({ canActivate: vi.fn().mockReturnValue(true) });
    moduleBuilder.overrideGuard(ApiKeyGuard).useValue({ canActivate: vi.fn().mockReturnValue(true) });
    const module: TestingModule = await moduleBuilder.compile();

    controller = module.get(AiChatController);
  });

  it('envelopes message stream events with ai_chat_stream lane metadata', async () => {
    service.sendMessageStream.mockImplementation(async function* () {
      yield { type: 'status', data: { text: 'working' } };
      yield { type: 'done', data: { messageId: 11, references: [], knowledgeReferences: [] } };
    });

    const res = makeSseResponse();
    await controller.streamMessage(10, { user: { id: 7 } as any }, { content: 'hello' }, res);

    expect(res.headers.get('Content-Type')).toBe('text/event-stream');
    expect(res.ended).toBe(true);

    const parsed = parseSseWrites(res.writes);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].eventType).toBe('status');
    expect(parsed[0].envelope.meta.lane).toBe('ai_chat_stream');
    expect(parsed[0].envelope.meta.eventType).toBe('status');
    expect(parsed[0].envelope.data).toEqual({ text: 'working' });
    expect(parsed[1].eventType).toBe('done');
    expect(parsed[1].envelope.meta.lane).toBe('ai_chat_stream');
  });

  it('envelopes stream errors with top-level error field', async () => {
    service.sendMessageStream.mockImplementation(async function* () {
      throw new Error('stream failed');
    });

    const res = makeSseResponse();
    await controller.streamMessage(10, { user: { id: 7 } as any }, { content: 'hello' }, res);

    const parsed = parseSseWrites(res.writes);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].eventType).toBe('error');
    expect(parsed[0].envelope.meta.lane).toBe('ai_chat_stream');
    expect(parsed[0].envelope.error).toContain('stream failed');
    expect(parsed[0].envelope.data.message).toContain('stream failed');
  });

  it('envelopes resume stream events with ai_chat_stream lane metadata', async () => {
    service.resumeMessageStream.mockImplementation(async function* () {
      yield { type: 'status', data: { text: 'resuming' } };
      yield { type: 'done', data: { messageId: 21, references: [], knowledgeReferences: [] } };
    });

    const res = makeSseResponse();
    await controller.resumeSession(5, { user: { id: 7 } as any }, { decision: 'approved' }, res);

    const parsed = parseSseWrites(res.writes);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].envelope.meta.lane).toBe('ai_chat_stream');
    expect(parsed[1].envelope.meta.eventType).toBe('done');
  });

  it('envelopes unified interrupt events with interruptType payload', async () => {
    service.sendMessageStream.mockImplementation(async function* () {
      yield {
        type: 'interrupt',
        data: {
          interruptType: 'proposal_review',
          correlationId: 'chat-10-1',
          panelId: 'proposal-review-10',
          payload: { proposals: [], folderId: 1, folderName: 'Folder #1' },
        },
      };
    });

    const res = makeSseResponse();
    await controller.streamMessage(10, { user: { id: 7 } as any }, { content: 'hello' }, res);

    const parsed = parseSseWrites(res.writes);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].eventType).toBe('interrupt');
    expect(parsed[0].envelope.meta.lane).toBe('ai_chat_stream');
    expect(parsed[0].envelope.data.interruptType).toBe('proposal_review');
    expect(parsed[0].envelope.data.panelId).toBe('proposal-review-10');
  });
});
