import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { KnowledgeDocument } from '../intelligence/domain/knowledge-document.entity';
import { ProductKnowledgeService } from './product-knowledge.service';
import { ProductKnowledgeController } from './product-knowledge.controller';
import { EmbeddingModule } from '../embedding/embedding.module';
import { StorageModule } from '../storage/storage.module';
import { IdentityModule } from '../identity/identity.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([KnowledgeDocument]),
    ConfigModule,
    EmbeddingModule,
    StorageModule,
    IdentityModule,
  ],
  providers: [ProductKnowledgeService],
  controllers: [ProductKnowledgeController],
  exports: [ProductKnowledgeService],
})
export class ProductKnowledgeModule {}
