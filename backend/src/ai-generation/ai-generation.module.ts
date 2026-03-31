import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiGenerationService } from './ai-generation.service';
import { AiGenerationController } from './ai-generation.controller';
import { EmbeddingModule } from '../embedding/embedding.module';
import { JiraModule } from '../jira/jira.module';
import { GenerationProfilesModule } from '../generation-profiles/generation-profiles.module';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [ConfigModule, EmbeddingModule, JiraModule, GenerationProfilesModule, ProductKnowledgeModule, UsersModule],
  providers: [AiGenerationService],
  controllers: [AiGenerationController],
  exports: [AiGenerationService],
})
export class AiGenerationModule {}
