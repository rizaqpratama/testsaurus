import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { AiChatService } from './ai-chat.service';
import { AiChatController } from './ai-chat.controller';
import { AiChatSession } from './ai-chat-session.entity';
import { AiChatMessage } from './ai-chat-message.entity';
import { EmbeddingModule } from '../embedding/embedding.module';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([AiChatSession, AiChatMessage]),
    EmbeddingModule,
    ProductKnowledgeModule,
  ],
  providers: [AiChatService],
  controllers: [AiChatController],
})
export class AiChatModule {}
