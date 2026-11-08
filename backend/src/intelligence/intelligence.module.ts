import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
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

import { ListPromptVersionsController } from './features/list-prompt-versions/list-prompt-versions.controller';
import { ClonePromptVersionController } from './features/clone-prompt-version/clone-prompt-version.controller';
import { ActivatePromptVersionController } from './features/activate-prompt-version/activate-prompt-version.controller';
import { UpdatePromptBlockController } from './features/update-prompt-block/update-prompt-block.controller';
import { DeletePromptVersionController } from './features/delete-prompt-version/delete-prompt-version.controller';
import { ListPromptVersionsUseCase } from './features/list-prompt-versions/list-prompt-versions.use-case';
import { ClonePromptVersionUseCase } from './features/clone-prompt-version/clone-prompt-version.use-case';
import { ActivatePromptVersionUseCase } from './features/activate-prompt-version/activate-prompt-version.use-case';
import { UpdatePromptBlockUseCase } from './features/update-prompt-block/update-prompt-block.use-case';
import { DeletePromptVersionUseCase } from './features/delete-prompt-version/delete-prompt-version.use-case';

import { PromptBlocks } from './domain/prompt-blocks';

import { GetPromptVersionController } from './features/get-prompt-version/get-prompt-version.controller';
import { GetPromptVersionUseCase } from './features/get-prompt-version/get-prompt-version.use-case';

import { PromptBlock } from './domain/prompt-block.entity';
import { PromptVersion } from './domain/prompt-version.entity';

@Module({
  imports: [IdentityModule, EmbeddingModule, TestManagementModule, TypeOrmModule.forFeature([PromptBlock, PromptVersion])],
  controllers: [
    GetPromptVersionController,
    ListPromptVersionsController, ClonePromptVersionController, ActivatePromptVersionController, UpdatePromptBlockController, DeletePromptVersionController,
    FindSimilarTestCasesController, SearchSemanticTestCasesController, ReembedProjectTestCasesController, EmbedMissingProjectTestCasesController,
  ],
  providers: [
    GetPromptVersionUseCase,
    PromptBlocks,
    ListPromptVersionsUseCase, ClonePromptVersionUseCase, ActivatePromptVersionUseCase, UpdatePromptBlockUseCase, DeletePromptVersionUseCase,
    FindSimilarTestCasesUseCase, SearchSemanticTestCasesUseCase, ReembedProjectTestCasesUseCase, EmbedMissingProjectTestCasesUseCase,
    IntelligenceProjectOwnershipAdapter,
  ],
  exports: [PromptBlocks],
})
export class IntelligenceModule {}
