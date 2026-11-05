import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { EmbeddingModule } from '../embedding/embedding.module';
import { GenerationProfilesModule } from '../generation-profiles/generation-profiles.module';
import { IdentityModule } from '../identity/identity.module';
import { JiraModule } from '../jira/jira.module';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { AiGenerationController } from './ai-generation.controller';
import { AiGenerationService } from './ai-generation.service';

@Module({
  imports: [
    ConfigModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 20 }]),
    EmbeddingModule,
    JiraModule,
    GenerationProfilesModule,
    ProductKnowledgeModule,
    IdentityModule,
    TestManagementModule,
  ],
  providers: [AiGenerationService],
  controllers: [AiGenerationController],
  exports: [AiGenerationService],
})
export class AiGenerationModule {}
