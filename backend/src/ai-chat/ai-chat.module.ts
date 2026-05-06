import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AiChatService } from './ai-chat.service';
import { AppManualService } from './app-manual.service';
import { PromptComposerService } from './prompt-composer.service';
import { ChatGraphService } from './graph/chat-graph.service';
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
import { TestCasesModule } from '../test-cases/test-cases.module';
import { PromptTemplatesModule } from '../prompt-templates/prompt-templates.module';

@Module({
  imports: [
    ConfigModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 20 }]),
    TypeOrmModule.forFeature([AiChatSession, AiChatMessage, AiChatFeedback]),
    EmbeddingModule,
    ProductKnowledgeModule,
    AiGenerationModule,
    FoldersModule,
    GenerationProfilesModule,
    JiraModule,
    UsersModule,
    TestCasesModule,
    PromptTemplatesModule,
  ],
  providers: [AiChatService, AppManualService, PromptComposerService, ChatGraphService],
  controllers: [AiChatController],
})
export class AiChatModule {}
