import { Module } from '@nestjs/common';
import { EmbeddingModule } from '../embedding/embedding.module';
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

@Module({ imports: [IdentityModule, EmbeddingModule, TestManagementModule], controllers: [FindSimilarTestCasesController, SearchSemanticTestCasesController, ReembedProjectTestCasesController, EmbedMissingProjectTestCasesController], providers: [
    FindSimilarTestCasesUseCase, SearchSemanticTestCasesUseCase, ReembedProjectTestCasesUseCase, EmbedMissingProjectTestCasesUseCase,IntelligenceProjectOwnershipAdapter] })
export class IntelligenceModule {}
