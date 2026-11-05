import { Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { IdentityModule } from '../identity/identity.module';
import { warnCatalogDuplicate } from '../intelligence/domain/catalog-duplicate-warning';
import { CatalogEnrichmentRegistry } from '../test-management/public/catalog-enrichment.registry';
import { TestManagementModule } from '../test-management/test-management.module';
import { EMBEDDING_PROVIDER } from './embedding-provider.interface';
import { EmbeddingService } from './embedding.service';
import { GeminiEmbeddingProvider } from './providers/gemini-embedding.provider';
import { SemanticSearchService } from './semantic-search.service';

@Module({
  imports: [ConfigModule, IdentityModule, TestManagementModule],
  providers: [
    GeminiEmbeddingProvider,
    {
      provide: EMBEDDING_PROVIDER,
      useExisting: GeminiEmbeddingProvider,
    },
    EmbeddingService,
    SemanticSearchService,
    { provide: 'CatalogEnrichmentRegistration',
      inject: [CatalogEnrichmentRegistry, EmbeddingService, SemanticSearchService],
      useFactory: (registry: CatalogEnrichmentRegistry, embedding: EmbeddingService, semantic: SemanticSearchService) => ({
        onModuleInit: () => registry.register({
          scheduleEmbed: (id) => embedding.scheduleEmbed(id),
          warnDuplicate: (id, content, projectId) => warnCatalogDuplicate(semantic, new Logger('TestCasesService'), id, content, projectId),
        }),
      }),
    },
  ],
  exports: [EmbeddingService, SemanticSearchService, EMBEDDING_PROVIDER],
})
export class EmbeddingModule {}
