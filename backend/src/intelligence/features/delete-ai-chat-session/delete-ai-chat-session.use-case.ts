import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class DeleteAiChatSessionUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { sessionId: number; userId: number }): Promise<void> {
    const { sessionId, userId } = input;
    return this.chat.deleteSession(sessionId, userId);
  }
}
