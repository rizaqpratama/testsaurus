import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class ListAiChatSessionsUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { projectId: number; userId: number }) {
    const { projectId, userId } = input;
    return this.chat.listSessions(projectId, userId);
  }
}
