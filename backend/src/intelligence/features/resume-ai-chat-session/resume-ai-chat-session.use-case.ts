import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class ResumeAiChatSessionUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { sessionId: number; userId: number; decision: 'approved' | 'rejected' }) {
    const { sessionId, userId, decision } = input;
    return this.chat.resumeMessageStream(sessionId, userId, decision);
  }
}
