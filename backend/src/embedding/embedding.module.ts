import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmbeddingService } from './embedding.service';
import { SemanticSearchService } from './semantic-search.service';

@Module({
  imports: [ConfigModule],
  providers: [EmbeddingService, SemanticSearchService],
  exports: [EmbeddingService, SemanticSearchService],
})
export class EmbeddingModule {}
