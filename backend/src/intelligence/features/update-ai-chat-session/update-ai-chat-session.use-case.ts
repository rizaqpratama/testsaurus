import { Injectable } from '@nestjs/common';
import { PatchAiChatSessionDto } from '../../domain/chat/dto/patch-ai-chat-session.dto';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class UpdateAiChatSessionUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { sessionId: number; userId: number; body: PatchAiChatSessionDto }) {
    const { sessionId, userId, body } = input;
    return this.chat.patchSession(sessionId, userId, body);
  }
}
