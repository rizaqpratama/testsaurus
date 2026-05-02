import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmbeddingService } from './embedding.service';
import { SemanticSearchService } from './semantic-search.service';
import { GeminiEmbeddingProvider } from './providers/gemini-embedding.provider';
import { EMBEDDING_PROVIDER } from './embedding-provider.interface';

@Module({
  imports: [ConfigModule],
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
