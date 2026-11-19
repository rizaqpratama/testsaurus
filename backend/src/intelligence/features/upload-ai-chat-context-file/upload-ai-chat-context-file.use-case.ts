import { Injectable } from '@nestjs/common';
import { AiChat } from '../../domain/chat/ai-chat';

@Injectable()
export class UploadAiChatContextFileUseCase {
  constructor(private readonly chat: AiChat) {}

  execute(input: { sessionId: number; userId: number; file: Express.Multer.File }) {
    const { sessionId, userId, file } = input;
    return this.chat.uploadContextFile(sessionId, userId, file);
  }
}
