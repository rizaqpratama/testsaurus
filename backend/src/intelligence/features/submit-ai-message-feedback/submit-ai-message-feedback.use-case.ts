import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class SubmitAiMessageFeedbackUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { messageId: number; userId: number; rating: 'thumbs_up' | 'thumbs_down' }): Promise<void> {
    const { messageId, userId, rating } = input;
    return this.chat.submitFeedback(messageId, userId, rating);
  }
}
