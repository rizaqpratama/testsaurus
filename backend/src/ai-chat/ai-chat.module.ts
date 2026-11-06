import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiGenerationModule } from '../ai-generation/ai-generation.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { GenerationProfilesModule } from '../generation-profiles/generation-profiles.module';
import { IdentityModule } from '../identity/identity.module';
import { JiraModule } from '../jira/jira.module';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { PromptTemplatesModule } from '../prompt-templates/prompt-templates.module';
import { StorageModule } from '../storage/storage.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { AiChatContextFile } from '../intelligence/domain/ai-chat-context-file.entity';
import { AiChatFeedback } from '../intelligence/domain/ai-chat-feedback.entity';
import { AiChatMessage } from '../intelligence/domain/ai-chat-message.entity';
import { AiChatSession } from '../intelligence/domain/ai-chat-session.entity';
import { AiChatController } from './ai-chat.controller';
import { AiChatService } from './ai-chat.service';
import { AppManualService } from './app-manual.service';
import { ChatGraphService } from './graph/chat-graph.service';
import { PromptComposerService } from './prompt-composer.service';

import { AiResponseGuardrailService } from '../intelligence/domain/ai-response-guardrail.service';
import { ParentChatGraphService } from './graph/parent-chat-graph.service';
import { IntentControllerService } from './intent-controller.service';

@Module({
  imports: [
    ConfigModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 20 }]),
    TypeOrmModule.forFeature([AiChatSession, AiChatMessage, AiChatFeedback, AiChatContextFile]),
    EmbeddingModule,
    ProductKnowledgeModule,
    AiGenerationModule,
    TestManagementModule,
    GenerationProfilesModule,
    JiraModule,
    IdentityModule,
    PromptTemplatesModule,
    StorageModule,
  ],
  providers: [AiChatService, AppManualService, PromptComposerService, ChatGraphService, IntentControllerService, ParentChatGraphService, AiResponseGuardrailService],
  controllers: [AiChatController],
})
export class AiChatModule {}
