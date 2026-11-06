import { Global, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityModule } from '../identity/identity.module';
import { AdminLlmModelCardsController } from './admin-llm-model-cards.controller';
import { LlmChatModelFactory } from './llm-chat-model.factory';
import { LlmModelCard } from '../intelligence/domain/llm-model-card.entity';
import { LlmModelCardsCatalogController } from './llm-model-cards-catalog.controller';
import { LlmModelCardsService } from './llm-model-cards.service';
import { LlmPlatformSettings } from '../intelligence/domain/llm-platform-settings.entity';
import { LlmProviderModelsService } from './llm-provider-models.service';
import { UserLlmModelCardsController } from './user-llm-model-cards.controller';

@Global()
@Module({
  imports: [IdentityModule,
    TypeOrmModule.forFeature([LlmModelCard, LlmPlatformSettings]),
    // Matches ai-chat.module.ts / ai-generation.module.ts — each module that
    // throttles registers its own root config.
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }]),
  ],
  providers: [LlmChatModelFactory, LlmModelCardsService, LlmProviderModelsService],
  exports: [LlmModelCardsService, LlmChatModelFactory, LlmProviderModelsService],
  controllers: [LlmModelCardsCatalogController, UserLlmModelCardsController, AdminLlmModelCardsController],
})
export class LlmModelCardsModule {}
