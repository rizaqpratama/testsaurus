import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class RegenerateAiMessageUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { messageId: number; userId: number }) {
    const { messageId, userId } = input;
    return this.chat.regenerateMessage(messageId, userId);
  }
}
