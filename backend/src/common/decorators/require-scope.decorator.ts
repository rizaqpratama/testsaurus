import { SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import { Scope } from '../scopes';
import { ProjectScopeGuard } from '../guards/project-scope.guard';

export type EntityType = 'TestCase' | 'TestRun' | 'TestRunItem' | 'TestRunArtifact' | 'Tag' | 'GenerationProfile' | 'KnowledgeDocument' | 'AiChatSession' | 'AiChatMessage';

export interface ScopeMeta {
  scopes: Scope[];
  /** Require every listed scope rather than the default any-of behavior. */
  all?: boolean;
  entityType: EntityType | null;
  /**
   * When true, a route whose projectId cannot be resolved (e.g. an optional
   * query param that was omitted) is allowed through instead of rejected —
   * the handler/service is responsible for scoping results to the caller's
   * own memberships in that case. Used for cross-project search endpoints.
   */
  optional?: boolean;
  /** Query string key to read projectId from, in addition to route params. */
  projectIdQueryParam?: string;
}

export interface RequireScopeOptions {
  all?: boolean;
  optional?: boolean;
  projectIdQueryParam?: string;
}

export const REQUIRED_SCOPE_KEY = 'requiredScope';

export const RequireScope = (
  scopes: Scope | Scope[],
  entityType: EntityType | null = null,
  options: RequireScopeOptions = {},
): MethodDecorator =>
  applyDecorators(
    SetMetadata(REQUIRED_SCOPE_KEY, {
      scopes: Array.isArray(scopes) ? scopes : [scopes],
      entityType,
      all: options.all ?? false,
      optional: options.optional ?? false,
      projectIdQueryParam: options.projectIdQueryParam,
    } satisfies ScopeMeta),
    UseGuards(ProjectScopeGuard),
  );
