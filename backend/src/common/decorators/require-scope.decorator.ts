import { SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import { Scope } from '../scopes';
import { ProjectScopeGuard } from '../guards/project-scope.guard';

export type EntityType = 'TestCase' | 'TestRun' | 'TestRunItem' | 'TestRunArtifact' | 'Tag' | 'GenerationProfile' | 'KnowledgeDocument' | 'AiChatSession' | 'AiChatMessage';

export interface ScopeMeta {
  scope: Scope;
  entityType: EntityType | null;
}

export const REQUIRED_SCOPE_KEY = 'requiredScope';

export const RequireScope = (scope: Scope, entityType: EntityType | null = null): MethodDecorator =>
  applyDecorators(
    SetMetadata(REQUIRED_SCOPE_KEY, { scope, entityType } satisfies ScopeMeta),
    UseGuards(ProjectScopeGuard),
  );
