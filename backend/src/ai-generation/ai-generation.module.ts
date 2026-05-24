import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AiGenerationService } from './ai-generation.service';
import { AiGenerationController } from './ai-generation.controller';
import { EmbeddingModule } from '../embedding/embedding.module';
import { JiraModule } from '../jira/jira.module';
import { GenerationProfilesModule } from '../generation-profiles/generation-profiles.module';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { UsersModule } from '../users/users.module';
import { TestCasesModule } from '../test-cases/test-cases.module';
import { FoldersModule } from '../folders/folders.module';
import { WorkflowsModule } from '../workflows/workflows.module';

@Module({
  imports: [
    ConfigModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 20 }]),
    EmbeddingModule,
    JiraModule,
    GenerationProfilesModule,
    ProductKnowledgeModule,
    UsersModule,
    TestCasesModule,
    FoldersModule,
    forwardRef(() => WorkflowsModule),
  ],
  providers: [AiGenerationService],
  controllers: [AiGenerationController],
  exports: [AiGenerationService],
})
export class AiGenerationModule {}
