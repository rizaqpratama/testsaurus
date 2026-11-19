import { StreamAiChatMessageController } from './features/stream-ai-chat-message/stream-ai-chat-message.controller';
import { StreamAiChatMessageUseCase } from './features/stream-ai-chat-message/stream-ai-chat-message.use-case';
import { ResumeAiChatSessionController } from './features/resume-ai-chat-session/resume-ai-chat-session.controller';
import { ResumeAiChatSessionUseCase } from './features/resume-ai-chat-session/resume-ai-chat-session.use-case';
import { AiChat } from './domain/chat/ai-chat';
import { AppManualService } from './domain/chat/app-manual.service';
import { ChatGraphService } from './domain/chat/graph/chat-graph.service';
import { PromptComposerService } from './domain/chat/prompt-composer.service';
import { IntentControllerService } from './domain/chat/intent-controller.service';
import { ParentChatGraphService } from './domain/chat/graph/parent-chat-graph.service';
import { AiResponseGuardrailService } from './domain/ai-response-guardrail.service';
import { AiChatContextFile } from './domain/ai-chat-context-file.entity';
import { AiChatFeedback } from './domain/ai-chat-feedback.entity';
import { AiChatMessage } from './domain/ai-chat-message.entity';
import { AiChatSession } from './domain/ai-chat-session.entity';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestCaseGeneration } from './domain/test-case-generation';
import { TicketReader } from './domain/ticket-reader';
import { JiraTicketReaderAdapter } from './adapters/jira-ticket-reader.adapter';
import { JiraService } from './adapters/jira.service';
import { GetServerCapabilitiesController } from './features/get-server-capabilities/get-server-capabilities.controller';
import { GetServerCapabilitiesUseCase } from './features/get-server-capabilities/get-server-capabilities.use-case';
import { GetJiraTicketController } from './features/get-jira-ticket/get-jira-ticket.controller';
import { GetJiraTicketUseCase } from './features/get-jira-ticket/get-jira-ticket.use-case';
import { GenerateProfileSuggestionController } from './features/generate-profile-suggestion/generate-profile-suggestion.controller';
import { GenerateProfileSuggestionUseCase } from './features/generate-profile-suggestion/generate-profile-suggestion.use-case';
import { ProductKnowledge } from './domain/product-knowledge';
import { IntelligenceProjectBackupFacade } from './public/intelligence-project-backup.facade';
import { StorageModule } from '../platform/public/storage.module';
import { LlmChatModelFactory } from './domain/llm/llm-chat-model.factory';
import { LlmProviderModelsService } from './domain/llm/llm-provider-models.service';
import { Logger } from '@nestjs/common';
import { warnCatalogDuplicate } from './domain/catalog-duplicate-warning';
import { CatalogEnrichmentRegistry } from '../test-management/public/catalog-enrichment.registry';
import { ProjectBackupParticipants } from '../test-management/public/project-backup-participants';
import { EMBEDDING_PROVIDER } from './domain/embedding/embedding-provider.interface';
import { EmbeddingService } from './domain/embedding/embedding.service';
import { SemanticSearchService } from './domain/embedding/semantic-search.service';
import { GeminiEmbeddingProvider } from './adapters/embedding/gemini-embedding.provider';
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

import { CreateAiChatSessionController } from './features/create-ai-chat-session/create-ai-chat-session.controller';
import { CreateAiChatSessionUseCase } from './features/create-ai-chat-session/create-ai-chat-session.use-case';

import { ListAiChatSessionsController } from './features/list-ai-chat-sessions/list-ai-chat-sessions.controller';
import { ListAiChatSessionsUseCase } from './features/list-ai-chat-sessions/list-ai-chat-sessions.use-case';

import { GetAiChatSessionController } from './features/get-ai-chat-session/get-ai-chat-session.controller';
import { GetAiChatSessionUseCase } from './features/get-ai-chat-session/get-ai-chat-session.use-case';

import { UpdateAiChatSessionController } from './features/update-ai-chat-session/update-ai-chat-session.controller';
import { UpdateAiChatSessionUseCase } from './features/update-ai-chat-session/update-ai-chat-session.use-case';

import { DeleteAiChatSessionController } from './features/delete-ai-chat-session/delete-ai-chat-session.controller';
import { DeleteAiChatSessionUseCase } from './features/delete-ai-chat-session/delete-ai-chat-session.use-case';

import { SubmitAiMessageFeedbackController } from './features/submit-ai-message-feedback/submit-ai-message-feedback.controller';
import { SubmitAiMessageFeedbackUseCase } from './features/submit-ai-message-feedback/submit-ai-message-feedback.use-case';

import { RegenerateAiMessageController } from './features/regenerate-ai-message/regenerate-ai-message.controller';
import { RegenerateAiMessageUseCase } from './features/regenerate-ai-message/regenerate-ai-message.use-case';

import { GenerateFromJiraSubgraphController } from './features/generate-from-jira-subgraph/generate-from-jira-subgraph.controller';
import { GenerateFromJiraSubgraphUseCase } from './features/generate-from-jira-subgraph/generate-from-jira-subgraph.use-case';

import { ListAiChatContextFilesController } from './features/list-ai-chat-context-files/list-ai-chat-context-files.controller';
import { ListAiChatContextFilesUseCase } from './features/list-ai-chat-context-files/list-ai-chat-context-files.use-case';

import { UploadAiChatContextFileController } from './features/upload-ai-chat-context-file/upload-ai-chat-context-file.controller';
import { UploadAiChatContextFileUseCase } from './features/upload-ai-chat-context-file/upload-ai-chat-context-file.use-case';

import { PromoteAiChatContextFileController } from './features/promote-ai-chat-context-file/promote-ai-chat-context-file.controller';
import { PromoteAiChatContextFileUseCase } from './features/promote-ai-chat-context-file/promote-ai-chat-context-file.use-case';

import { DeleteAiChatContextFileController } from './features/delete-ai-chat-context-file/delete-ai-chat-context-file.controller';
import { DeleteAiChatContextFileUseCase } from './features/delete-ai-chat-context-file/delete-ai-chat-context-file.use-case';

@Module({
  imports: [ConfigModule, IdentityModule, StorageModule, TestManagementModule, ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }]), TypeOrmModule.forFeature([PromptBlock, PromptVersion, GenerationProfile, LlmModelCard, LlmPlatformSettings, KnowledgeDocument, AiChatSession, AiChatMessage, AiChatFeedback, AiChatContextFile])],
  controllers: [
    GetServerCapabilitiesController,
    StreamAiChatMessageController, ResumeAiChatSessionController,
    DeleteAiChatContextFileController,
    PromoteAiChatContextFileController,
    UploadAiChatContextFileController,
    ListAiChatContextFilesController,
    GenerateFromJiraSubgraphController,
    RegenerateAiMessageController,
    SubmitAiMessageFeedbackController,
    DeleteAiChatSessionController,
    UpdateAiChatSessionController,
    GetAiChatSessionController,
    ListAiChatSessionsController,
    CreateAiChatSessionController,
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
    GeminiEmbeddingProvider,
    { provide: EMBEDDING_PROVIDER, useExisting: GeminiEmbeddingProvider },
    EmbeddingService,
    SemanticSearchService,
    {
      provide: 'CatalogEnrichmentRegistration',
      inject: [CatalogEnrichmentRegistry, EmbeddingService, SemanticSearchService],
      useFactory: (registry: CatalogEnrichmentRegistry, embedding: EmbeddingService, semantic: SemanticSearchService) => ({
        onModuleInit: () => registry.register({
          scheduleEmbed: (id) => embedding.scheduleEmbed(id),
          warnDuplicate: (id, content, projectId) => warnCatalogDuplicate(semantic, new Logger('TestCasesService'), id, content, projectId),
        }),
      }),
    },
    {
      provide: 'BackupIntelligenceRegistration',
      inject: [ProjectBackupParticipants, IntelligenceProjectBackupFacade],
      useFactory: (registry: ProjectBackupParticipants, intelligence: IntelligenceProjectBackupFacade) => {
        registry.registerIntelligence(intelligence); return true;
      },
    },
    GetServerCapabilitiesUseCase,
    StreamAiChatMessageUseCase, ResumeAiChatSessionUseCase,
    DeleteAiChatContextFileUseCase,
    PromoteAiChatContextFileUseCase,
    UploadAiChatContextFileUseCase,
    ListAiChatContextFilesUseCase,
    GenerateFromJiraSubgraphUseCase,
    RegenerateAiMessageUseCase,
    SubmitAiMessageFeedbackUseCase,
    DeleteAiChatSessionUseCase,
    UpdateAiChatSessionUseCase,
    GetAiChatSessionUseCase,
    ListAiChatSessionsUseCase,
    CreateAiChatSessionUseCase,
    TestCaseGeneration,
    AiChat, AppManualService, PromptComposerService, ChatGraphService, IntentControllerService, ParentChatGraphService, AiResponseGuardrailService,
    JiraService, { provide: TicketReader, useClass: JiraTicketReaderAdapter },
    GetJiraTicketUseCase, GenerateProfileSuggestionUseCase,
    ProductKnowledge, IntelligenceProjectBackupFacade,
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
})
export class IntelligenceModule {}
