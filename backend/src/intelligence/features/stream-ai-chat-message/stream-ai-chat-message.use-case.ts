import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class StreamAiChatMessageUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { sessionId: number; userId: number; content: string; context?: { testCaseId?: number; pathname?: string } }) {
    const { sessionId, userId, content, context } = input;
    return this.chat.sendMessageStream(sessionId, userId, content, context);
  }
}
