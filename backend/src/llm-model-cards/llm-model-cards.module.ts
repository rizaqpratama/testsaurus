import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LlmModelCard } from './llm-model-card.entity';
import { LlmPlatformSettings } from './llm-platform-settings.entity';
import { CredentialsCryptoService } from './credentials-crypto.service';
import { LlmChatModelFactory } from './llm-chat-model.factory';
import { LlmModelCardsService } from './llm-model-cards.service';
import { LlmModelCardsCatalogController } from './llm-model-cards-catalog.controller';
import { UserLlmModelCardsController } from './user-llm-model-cards.controller';
import { AdminLlmModelCardsController } from './admin-llm-model-cards.controller';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([LlmModelCard, LlmPlatformSettings])],
  providers: [CredentialsCryptoService, LlmChatModelFactory, LlmModelCardsService],
  exports: [LlmModelCardsService, LlmChatModelFactory, CredentialsCryptoService],
  controllers: [LlmModelCardsCatalogController, UserLlmModelCardsController, AdminLlmModelCardsController],
})
export class LlmModelCardsModule {}
