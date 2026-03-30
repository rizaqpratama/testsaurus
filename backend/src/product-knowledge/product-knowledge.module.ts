import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { KnowledgeDocument } from './knowledge-document.entity';
import { ProductKnowledgeService } from './product-knowledge.service';
import { ProductKnowledgeController } from './product-knowledge.controller';
import { EmbeddingModule } from '../embedding/embedding.module';
import { StorageModule } from '../storage/storage.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([KnowledgeDocument]),
    ConfigModule,
    EmbeddingModule,
    StorageModule,
    UsersModule,
  ],
  providers: [ProductKnowledgeService],
  controllers: [ProductKnowledgeController],
  exports: [ProductKnowledgeService],
})
export class ProductKnowledgeModule {}
