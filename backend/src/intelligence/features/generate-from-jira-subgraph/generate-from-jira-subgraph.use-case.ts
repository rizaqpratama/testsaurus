import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class GenerateFromJiraSubgraphUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { projectId: number; userId: number; body: { ticketId: string; folderId?: number; profileId?: number } }) {
    const { projectId, userId, body } = input;
    return this.chat.generateFromJiraSubgraph(projectId, userId, body);
  }
}
