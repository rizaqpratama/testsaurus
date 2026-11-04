import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { IdentityModule } from '../identity/identity.module';
import { EMBEDDING_PROVIDER } from './embedding-provider.interface';
import { EmbeddingService } from './embedding.service';
import { GeminiEmbeddingProvider } from './providers/gemini-embedding.provider';
import { SemanticSearchService } from './semantic-search.service';

@Module({
  imports: [ConfigModule, IdentityModule],
  providers: [
    GeminiEmbeddingProvider,
    {
      provide: EMBEDDING_PROVIDER,
      useExisting: GeminiEmbeddingProvider,
    },
    EmbeddingService,
    SemanticSearchService,
  ],
  exports: [EmbeddingService, SemanticSearchService, EMBEDDING_PROVIDER],
})
export class EmbeddingModule {}
