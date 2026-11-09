import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class DeleteAiChatContextFileUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { sessionId: number; fileId: number; userId: number }): Promise<void> {
    const { sessionId, fileId, userId } = input;
    return this.chat.deleteContextFile(sessionId, fileId, userId);
  }
}
