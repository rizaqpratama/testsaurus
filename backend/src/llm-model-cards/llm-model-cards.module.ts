import { PlatformModule } from '../platform/platform.module';
import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { LlmModelCard } from './llm-model-card.entity';
import { LlmPlatformSettings } from './llm-platform-settings.entity';
import { LlmChatModelFactory } from './llm-chat-model.factory';
import { LlmModelCardsService } from './llm-model-cards.service';
import { LlmProviderModelsService } from './llm-provider-models.service';
import { LlmModelCardsCatalogController } from './llm-model-cards-catalog.controller';
import { UserLlmModelCardsController } from './user-llm-model-cards.controller';
import { AdminLlmModelCardsController } from './admin-llm-model-cards.controller';

@Global()
@Module({
  imports: [PlatformModule,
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
