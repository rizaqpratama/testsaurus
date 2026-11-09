import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class ListAiChatContextFilesUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { sessionId: number; userId: number }) {
    const { sessionId, userId } = input;
    return this.chat.listContextFiles(sessionId, userId);
  }
}
