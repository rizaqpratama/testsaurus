import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class PromoteAiChatContextFileUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { sessionId: number; fileId: number; userId: number; body?: { name?: string; description?: string } }) {
    const { sessionId, fileId, userId, body } = input;
    return this.chat.promoteContextFile(sessionId, fileId, userId, body);
  }
}
