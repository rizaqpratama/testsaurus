import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestCaseGeneration } from './domain/test-case-generation';
import { TicketReader } from './domain/ticket-reader';
import { JiraTicketReaderAdapter } from './adapters/jira-ticket-reader.adapter';
import { JiraModule } from '../jira/jira.module';
import { GetJiraTicketController } from './features/get-jira-ticket/get-jira-ticket.controller';
import { GetJiraTicketUseCase } from './features/get-jira-ticket/get-jira-ticket.use-case';
import { GenerateProfileSuggestionController } from './features/generate-profile-suggestion/generate-profile-suggestion.controller';
import { GenerateProfileSuggestionUseCase } from './features/generate-profile-suggestion/generate-profile-suggestion.use-case';
import { ProductKnowledge } from './domain/product-knowledge';
import { StorageModule } from '../storage/storage.module';
import { LlmChatModelFactory } from '../llm-model-cards/llm-chat-model.factory';
import { LlmProviderModelsService } from '../llm-model-cards/llm-provider-models.service';
import { EmbeddingModule } from '../embedding/embedding.module';
import { IdentityModule } from '../identity/identity.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { IntelligenceProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { EmbedMissingProjectTestCasesController } from './features/embed-missing-project-test-cases/embed-missing-project-test-cases.controller';
import { EmbedMissingProjectTestCasesUseCase } from './features/embed-missing-project-test-cases/embed-missing-project-test-cases.use-case';
import { FindSimilarTestCasesController } from './features/find-similar-test-cases/find-similar-test-cases.controller';
import { FindSimilarTestCasesUseCase } from './features/find-similar-test-cases/find-similar-test-cases.use-case';
import { ReembedProjectTestCasesController } from './features/reembed-project-test-cases/reembed-project-test-cases.controller';
import { ReembedProjectTestCasesUseCase } from './features/reembed-project-test-cases/reembed-project-test-cases.use-case';
import { SearchSemanticTestCasesController } from './features/search-semantic-test-cases/search-semantic-test-cases.controller';
import { SearchSemanticTestCasesUseCase } from './features/search-semantic-test-cases/search-semantic-test-cases.use-case';

import { ListPromptVersionsController } from './features/list-prompt-versions/list-prompt-versions.controller';
import { ClonePromptVersionController } from './features/clone-prompt-version/clone-prompt-version.controller';
import { ActivatePromptVersionController } from './features/activate-prompt-version/activate-prompt-version.controller';
import { UpdatePromptBlockController } from './features/update-prompt-block/update-prompt-block.controller';
import { DeletePromptVersionController } from './features/delete-prompt-version/delete-prompt-version.controller';
import { ListPromptVersionsUseCase } from './features/list-prompt-versions/list-prompt-versions.use-case';
import { ClonePromptVersionUseCase } from './features/clone-prompt-version/clone-prompt-version.use-case';
import { ActivatePromptVersionUseCase } from './features/activate-prompt-version/activate-prompt-version.use-case';
import { UpdatePromptBlockUseCase } from './features/update-prompt-block/update-prompt-block.use-case';
import { DeletePromptVersionUseCase } from './features/delete-prompt-version/delete-prompt-version.use-case';

import { PromptBlocks } from './domain/prompt-blocks';

import { GetPromptVersionController } from './features/get-prompt-version/get-prompt-version.controller';
import { GetPromptVersionUseCase } from './features/get-prompt-version/get-prompt-version.use-case';

import { PromptBlock } from './domain/prompt-block.entity';
import { PromptVersion } from './domain/prompt-version.entity';

import { CreateGenerationProfileController } from './features/create-generation-profile/create-generation-profile.controller';
import { UpdateGenerationProfileController } from './features/update-generation-profile/update-generation-profile.controller';
import { DeleteGenerationProfileController } from './features/delete-generation-profile/delete-generation-profile.controller';
import { CreateGenerationProfileUseCase } from './features/create-generation-profile/create-generation-profile.use-case';
import { UpdateGenerationProfileUseCase } from './features/update-generation-profile/update-generation-profile.use-case';
import { DeleteGenerationProfileUseCase } from './features/delete-generation-profile/delete-generation-profile.use-case';

import { GenerationProfiles } from './domain/generation-profiles';

import { GenerationProfile } from './domain/generation-profile.entity';

import { ListGenerationProfilesController } from './features/list-generation-profiles/list-generation-profiles.controller';
import { ListGenerationProfilesUseCase } from './features/list-generation-profiles/list-generation-profiles.use-case';

import { GetGenerationProfileController } from './features/get-generation-profile/get-generation-profile.controller';
import { GetGenerationProfileUseCase } from './features/get-generation-profile/get-generation-profile.use-case';

import { ListSystemLlmModelCardsController } from './features/list-system-llm-model-cards/list-system-llm-model-cards.controller';
import { CreateSystemLlmModelCardController } from './features/create-system-llm-model-card/create-system-llm-model-card.controller';
import { UpdateSystemLlmModelCardController } from './features/update-system-llm-model-card/update-system-llm-model-card.controller';
import { DeleteSystemLlmModelCardController } from './features/delete-system-llm-model-card/delete-system-llm-model-card.controller';
import { SetPlatformDefaultLlmModelController } from './features/set-platform-default-llm-model/set-platform-default-llm-model.controller';
import { ListSystemLlmModelCardsUseCase } from './features/list-system-llm-model-cards/list-system-llm-model-cards.use-case';
import { CreateSystemLlmModelCardUseCase } from './features/create-system-llm-model-card/create-system-llm-model-card.use-case';
import { UpdateSystemLlmModelCardUseCase } from './features/update-system-llm-model-card/update-system-llm-model-card.use-case';
import { DeleteSystemLlmModelCardUseCase } from './features/delete-system-llm-model-card/delete-system-llm-model-card.use-case';
import { SetPlatformDefaultLlmModelUseCase } from './features/set-platform-default-llm-model/set-platform-default-llm-model.use-case';

import { LlmModelCards } from './domain/llm-model-cards';

import { LlmModelCard } from './domain/llm-model-card.entity';
import { LlmPlatformSettings } from './domain/llm-platform-settings.entity';

import { ListPersonalLlmModelCardsController } from './features/list-personal-llm-model-cards/list-personal-llm-model-cards.controller';
import { CreatePersonalLlmModelCardController } from './features/create-personal-llm-model-card/create-personal-llm-model-card.controller';
import { UpdatePersonalLlmModelCardController } from './features/update-personal-llm-model-card/update-personal-llm-model-card.controller';
import { DeletePersonalLlmModelCardController } from './features/delete-personal-llm-model-card/delete-personal-llm-model-card.controller';
import { ListPersonalLlmModelCardsUseCase } from './features/list-personal-llm-model-cards/list-personal-llm-model-cards.use-case';
import { CreatePersonalLlmModelCardUseCase } from './features/create-personal-llm-model-card/create-personal-llm-model-card.use-case';
import { UpdatePersonalLlmModelCardUseCase } from './features/update-personal-llm-model-card/update-personal-llm-model-card.use-case';
import { DeletePersonalLlmModelCardUseCase } from './features/delete-personal-llm-model-card/delete-personal-llm-model-card.use-case';

import { ListLlmModelCardCatalogController } from './features/list-llm-model-card-catalog/list-llm-model-card-catalog.controller';
import { ListLlmModelCardCatalogUseCase } from './features/list-llm-model-card-catalog/list-llm-model-card-catalog.use-case';

import { ListLlmProviderModelsController } from './features/list-llm-provider-models/list-llm-provider-models.controller';
import { ListLlmProviderModelsUseCase } from './features/list-llm-provider-models/list-llm-provider-models.use-case';

import { ListKnowledgeDocumentsController } from './features/list-knowledge-documents/list-knowledge-documents.controller';
import { CreateKnowledgeDocumentFromFileController } from './features/create-knowledge-document-from-file/create-knowledge-document-from-file.controller';
import { CreateKnowledgeDocumentFromConfluenceController } from './features/create-knowledge-document-from-confluence/create-knowledge-document-from-confluence.controller';
import { UpdateKnowledgeDocumentController } from './features/update-knowledge-document/update-knowledge-document.controller';
import { DeleteKnowledgeDocumentController } from './features/delete-knowledge-document/delete-knowledge-document.controller';
import { ReindexKnowledgeDocumentController } from './features/reindex-knowledge-document/reindex-knowledge-document.controller';
import { ListKnowledgeDocumentsUseCase } from './features/list-knowledge-documents/list-knowledge-documents.use-case';
import { CreateKnowledgeDocumentFromFileUseCase } from './features/create-knowledge-document-from-file/create-knowledge-document-from-file.use-case';
import { CreateKnowledgeDocumentFromConfluenceUseCase } from './features/create-knowledge-document-from-confluence/create-knowledge-document-from-confluence.use-case';
import { UpdateKnowledgeDocumentUseCase } from './features/update-knowledge-document/update-knowledge-document.use-case';
import { DeleteKnowledgeDocumentUseCase } from './features/delete-knowledge-document/delete-knowledge-document.use-case';
import { ReindexKnowledgeDocumentUseCase } from './features/reindex-knowledge-document/reindex-knowledge-document.use-case';

import { KnowledgeDocument } from './domain/knowledge-document.entity';

import { CreateKnowledgeDocumentFromTextController } from './features/create-knowledge-document-from-text/create-knowledge-document-from-text.controller';
import { CreateKnowledgeDocumentFromTextUseCase } from './features/create-knowledge-document-from-text/create-knowledge-document-from-text.use-case';

import { GetKnowledgeDocumentContentController } from './features/get-knowledge-document-content/get-knowledge-document-content.controller';
import { GetKnowledgeDocumentContentUseCase } from './features/get-knowledge-document-content/get-knowledge-document-content.use-case';

import { GetKnowledgeDocumentController } from './features/get-knowledge-document/get-knowledge-document.controller';
import { GetKnowledgeDocumentUseCase } from './features/get-knowledge-document/get-knowledge-document.use-case';

@Module({
  imports: [ConfigModule, JiraModule, IdentityModule, EmbeddingModule, StorageModule, TestManagementModule, ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }]), TypeOrmModule.forFeature([PromptBlock, PromptVersion, GenerationProfile, LlmModelCard, LlmPlatformSettings, KnowledgeDocument])],
  controllers: [
    GetJiraTicketController, GenerateProfileSuggestionController,
    GetKnowledgeDocumentController,
    GetKnowledgeDocumentContentController,
    CreateKnowledgeDocumentFromTextController,
    ListKnowledgeDocumentsController, CreateKnowledgeDocumentFromFileController, CreateKnowledgeDocumentFromConfluenceController, UpdateKnowledgeDocumentController, DeleteKnowledgeDocumentController, ReindexKnowledgeDocumentController,
    ListLlmProviderModelsController,
    ListLlmModelCardCatalogController,
    ListPersonalLlmModelCardsController, CreatePersonalLlmModelCardController, UpdatePersonalLlmModelCardController, DeletePersonalLlmModelCardController,
    ListSystemLlmModelCardsController, CreateSystemLlmModelCardController, UpdateSystemLlmModelCardController, DeleteSystemLlmModelCardController, SetPlatformDefaultLlmModelController,
    GetGenerationProfileController,
    ListGenerationProfilesController,
    CreateGenerationProfileController, UpdateGenerationProfileController, DeleteGenerationProfileController,
    GetPromptVersionController,
    ListPromptVersionsController, ClonePromptVersionController, ActivatePromptVersionController, UpdatePromptBlockController, DeletePromptVersionController,
    FindSimilarTestCasesController, SearchSemanticTestCasesController, ReembedProjectTestCasesController, EmbedMissingProjectTestCasesController,
  ],
  providers: [
    TestCaseGeneration,
    { provide: TicketReader, useClass: JiraTicketReaderAdapter },
    GetJiraTicketUseCase, GenerateProfileSuggestionUseCase,
    ProductKnowledge,
    GetKnowledgeDocumentUseCase,
    GetKnowledgeDocumentContentUseCase,
    CreateKnowledgeDocumentFromTextUseCase,
    ListKnowledgeDocumentsUseCase, CreateKnowledgeDocumentFromFileUseCase, CreateKnowledgeDocumentFromConfluenceUseCase, UpdateKnowledgeDocumentUseCase, DeleteKnowledgeDocumentUseCase, ReindexKnowledgeDocumentUseCase,
    LlmChatModelFactory, LlmProviderModelsService,
    ListLlmProviderModelsUseCase,
    ListLlmModelCardCatalogUseCase,
    ListPersonalLlmModelCardsUseCase, CreatePersonalLlmModelCardUseCase, UpdatePersonalLlmModelCardUseCase, DeletePersonalLlmModelCardUseCase,
    LlmModelCards,
    ListSystemLlmModelCardsUseCase, CreateSystemLlmModelCardUseCase, UpdateSystemLlmModelCardUseCase, DeleteSystemLlmModelCardUseCase, SetPlatformDefaultLlmModelUseCase,
    GetGenerationProfileUseCase,
    ListGenerationProfilesUseCase,
    GenerationProfiles,
    CreateGenerationProfileUseCase, UpdateGenerationProfileUseCase, DeleteGenerationProfileUseCase,
    GetPromptVersionUseCase,
    PromptBlocks,
    ListPromptVersionsUseCase, ClonePromptVersionUseCase, ActivatePromptVersionUseCase, UpdatePromptBlockUseCase, DeletePromptVersionUseCase,
    FindSimilarTestCasesUseCase, SearchSemanticTestCasesUseCase, ReembedProjectTestCasesUseCase, EmbedMissingProjectTestCasesUseCase,
    IntelligenceProjectOwnershipAdapter,
  ],
  exports: [TestCaseGeneration, TicketReader, ProductKnowledge, PromptBlocks, GenerationProfiles, LlmModelCards, LlmChatModelFactory, LlmProviderModelsService],
})
export class IntelligenceModule {}
