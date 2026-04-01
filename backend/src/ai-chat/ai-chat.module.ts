import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { AiChatService } from './ai-chat.service';
import { AiChatController } from './ai-chat.controller';
import { AiChatSession } from './ai-chat-session.entity';
import { AiChatMessage } from './ai-chat-message.entity';
import { AiChatFeedback } from './ai-chat-feedback.entity';
import { EmbeddingModule } from '../embedding/embedding.module';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { AiGenerationModule } from '../ai-generation/ai-generation.module';
import { FoldersModule } from '../folders/folders.module';
import { GenerationProfilesModule } from '../generation-profiles/generation-profiles.module';
import { JiraModule } from '../jira/jira.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([AiChatSession, AiChatMessage, AiChatFeedback]),
    EmbeddingModule,
    ProductKnowledgeModule,
    AiGenerationModule,
    FoldersModule,
    GenerationProfilesModule,
    JiraModule,
    UsersModule,
  ],
  providers: [AiChatService],
  controllers: [AiChatController],
})
export class AiChatModule {}
