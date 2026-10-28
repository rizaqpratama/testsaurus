import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { UsersService } from '../../users/users.service';
import { User } from '../../users/user.entity';
import { Folder } from '../../folders/folder.entity';
import { TestCase } from '../../test-cases/test-case.entity';
import { TestRun } from '../../test-runs/test-run.entity';
import { TestRunItem } from '../../test-runs/test-run-item.entity';
import { TestRunArtifact } from '../../test-runs/test-run-artifact.entity';
import { Tag } from '../../tags/tag.entity';
import { GenerationProfile } from '../../generation-profiles/generation-profile.entity';
import { KnowledgeDocument } from '../../product-knowledge/knowledge-document.entity';
import { AiChatSession } from '../../ai-chat/ai-chat-session.entity';
import { AiChatMessage } from '../../ai-chat/ai-chat-message.entity';
import { REQUIRED_SCOPE_KEY, ScopeMeta } from '../decorators/require-scope.decorator';
import { API_KEY_AUTH_FLAG, API_KEY_REQUEST_KEY } from './api-key.guard';
import { ApiKey } from '../../users/api-key.entity';
import { Scope } from '../scopes';
import { canonicalArtifactStorageKey } from '../../test-runs/artifact-storage-key';

@Injectable()
export class ProjectScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly dataSource: DataSource,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const meta = this.reflector.get<ScopeMeta>(REQUIRED_SCOPE_KEY, context.getHandler());
    if (!meta) return true;

    const req = context.switchToHttp().getRequest();
    const user: User = req.user;
    if (!user) throw new UnauthorizedException();

    const projectId = await this.resolveProjectId(req, meta);
    if (!projectId) {
      if (!meta.optional) throw new ForbiddenException('Cannot resolve project');
      // Optional + unresolved (e.g. a cross-project search with no projectId
      // given): per-project membership can't be checked, but the scope
      // requirement itself must still hold — the caller's own membership
      // scoping happens downstream in the service. Without this, any
      // authenticated caller — regardless of scope — sails through.
      return this.checkScopeOnly(req, user, meta);
    }

    // ── API key auth: use the key's embedded scopes and projectIds ─────────
    if ((req as any)[API_KEY_AUTH_FLAG] === true) {
      const apiKey: ApiKey = (req as any)[API_KEY_REQUEST_KEY];
      if (apiKey.projectIds !== null && !apiKey.projectIds.includes(projectId)) {
        throw new ForbiddenException('API key does not have access to this project');
      }
      const hasAnyScope = this.hasScopes(meta, (scope) => apiKey.scopes.includes(scope));
      if (!hasAnyScope) {
        throw new ForbiddenException(`API key requires ${meta.all ? 'all' : 'any'} of scopes: ${meta.scopes.join(', ')}`);
      }

      // apiKey.projectIds/scopes are a static snapshot from key-creation time.
      // Re-check the owner's current membership on every request so revoking a
      // user's project access also revokes any key they previously issued for
      // it. `user` is the key owner, loaded fresh per request by ApiKeyGuard,
      // so `user.isSuperAdmin` reflects their status now, not at creation time.
      if (!user.isSuperAdmin) {
        const roles = await this.usersService.getUserProjectRoles(user.id, projectId);
        if (!roles.length) {
          throw new ForbiddenException('API key owner is no longer a member of this project');
        }
      }
      return true;
    }

    // ── JWT auth: use role-based scopes from DB ────────────────────────────
    if (user.isSuperAdmin) return true;

    const roles = await this.usersService.getUserProjectRoles(user.id, projectId);
    if (!roles.length) throw new ForbiddenException('Not a member of this project');

    const scopes = new Set(roles.flatMap((r) => r.scopes ?? []));
    const hasAnyScope = this.hasScopes(meta, (scope) => scopes.has(scope));
    if (!hasAnyScope) {
      throw new ForbiddenException(`Requires ${meta.all ? 'all' : 'any'} of scopes: ${meta.scopes.join(', ')}`);
    }
    return true;
  }

  /**
   * Used for optional routes when no projectId could be resolved. There's no
   * single project to check membership against, so this only verifies the
   * caller holds the required scope somewhere — a project-restricted API key
   * must supply an explicit projectId instead, since its allowlist can't be
   * checked without one. Callers of this path (e.g. cross-project search)
   * must independently re-derive the caller's live memberships downstream,
   * since neither branch here re-checks membership per project.
   */
  private async checkScopeOnly(req: any, user: User, meta: ScopeMeta): Promise<boolean> {
    if ((req as any)[API_KEY_AUTH_FLAG] === true) {
      const apiKey: ApiKey = (req as any)[API_KEY_REQUEST_KEY];
      if (apiKey.projectIds !== null) {
        throw new ForbiddenException('API key is restricted to specific projects; a projectId is required');
      }
      const hasAnyScope = this.hasScopes(meta, (scope) => apiKey.scopes.includes(scope));
      if (!hasAnyScope) {
        throw new ForbiddenException(`API key requires ${meta.all ? 'all' : 'any'} of scopes: ${meta.scopes.join(', ')}`);
      }
      return true;
    }

    if (user.isSuperAdmin) return true;

    const effectiveScopes = await this.usersService.getUserEffectiveScopes(user.id);
    const hasAnyScope = this.hasScopes(meta, (scope) => effectiveScopes.has(scope));
    if (!hasAnyScope) {
      throw new ForbiddenException(`Requires ${meta.all ? 'all' : 'any'} of scopes: ${meta.scopes.join(', ')}`);
    }
    return true;
  }

  private hasScopes(meta: ScopeMeta, has: (scope: Scope) => boolean): boolean {
    return meta.all ? meta.scopes.every(has) : meta.scopes.some(has);
  }

  private async resolveProjectId(req: any, meta: ScopeMeta): Promise<number | null> {
    const params = req.params ?? {};

    if (params.projectId) return Number(params.projectId);

    // Optional routes may also carry projectId as a query param (e.g. list/search
    // endpoints where omitting it means "search across my own projects").
    if (meta.optional) {
      const queryParam = meta.projectIdQueryParam ?? 'projectId';
      const queryValue = req.query?.[queryParam];
      if (queryValue != null && typeof queryValue !== 'object') return Number(queryValue);
    }

    // GET /uploads/*key names the artifact by its storage key, not a numeric id,
    // so nothing above can resolve it (issue #96).
    if (params.key && meta.entityType === 'TestRunArtifact') {
      // A nested key arrives as segments; storedName holds the whole path.
      const objectKey = Array.isArray(params.key) ? params.key.join('/') : String(params.key);
      return this.resolveByStoredName(objectKey);
    }

    if (params.folderId) {
      const f = await this.dataSource
        .getRepository(Folder)
        .findOne({ where: { id: Number(params.folderId) }, select: ['projectId'] });
      return f?.projectId ?? null;
    }

    // Nested test-run routes use `:runId` alongside identifiers such as
    // `:executionId` and `:itemId`. When the required scope is for TestRun,
    // resolve the owning project from the run itself; treating itemId as a
    // TestRun id makes API-key authorization fail before the handler runs.
    if (params.runId && meta.entityType === 'TestRun') {
      return this.resolveByEntityType(Number(params.runId), meta.entityType);
    }

    const entityId = params.id ?? params.testCaseId ?? params.itemId;
    if (entityId) {
      if (meta.entityType) {
        return this.resolveByEntityType(Number(entityId), meta.entityType);
      }
      return Number(entityId);
    }

    // Ingest-style routes carry the run id in the body (JSON) or the query string
    // (multipart uploads, whose body is parsed by FileInterceptor — i.e. after guards).
    const runId = req.body?.runId ?? req.query?.runId;
    if (runId != null && typeof runId !== 'object' && meta.entityType) {
      return this.resolveByEntityType(Number(runId), meta.entityType);
    }

    return null;
  }

  /**
   * Resolves the owning project for a storage key. A key with no artifact row
   * behind it returns null, which the caller turns into a refusal — that is what
   * keeps this route to test-run artifacts, rather than every object in the
   * shared bucket.
   */
  private async resolveByStoredName(storedName: string): Promise<number | null> {
    const canonical = canonicalArtifactStorageKey(storedName);
    const artifact = await this.dataSource
      .getRepository(TestRunArtifact)
      .findOne({ where: { storedName: canonical }, relations: ['testRunItem', 'testRunItem.testRun'] });
    return artifact?.testRunItem?.testRun?.projectId ?? null;
  }

  private async resolveByEntityType(id: number, type: ScopeMeta['entityType']): Promise<number | null> {
    switch (type) {
      case 'TestCase': {
        const tc = await this.dataSource
          .getRepository(TestCase)
          .findOne({ where: { id }, select: ['projectId'] });
        return tc?.projectId ?? null;
      }
      case 'TestRun': {
        const run = await this.dataSource
          .getRepository(TestRun)
          .findOne({ where: { id }, select: ['projectId'] });
        return run?.projectId ?? null;
      }
      case 'TestRunItem': {
        const item = await this.dataSource
          .getRepository(TestRunItem)
          .findOne({ where: { id }, relations: ['testRun'] });
        return item?.testRun?.projectId ?? null;
      }
      case 'TestRunArtifact': {
        const artifact = await this.dataSource
          .getRepository(TestRunArtifact)
          .findOne({ where: { id }, relations: ['testRunItem', 'testRunItem.testRun'] });
        return artifact?.testRunItem?.testRun?.projectId ?? null;
      }
      case 'Tag': {
        const tag = await this.dataSource
          .getRepository(Tag)
          .findOne({ where: { id }, select: ['projectId'] });
        return tag?.projectId ?? null;
      }
      case 'GenerationProfile': {
        const profile = await this.dataSource
          .getRepository(GenerationProfile)
          .findOne({ where: { id }, select: ['projectId'] });
        return profile?.projectId ?? null;
      }
      case 'KnowledgeDocument': {
        const doc = await this.dataSource
          .getRepository(KnowledgeDocument)
          .findOne({ where: { id }, select: ['projectId'] });
        return doc?.projectId ?? null;
      }
      case 'AiChatSession': {
        const session = await this.dataSource
          .getRepository(AiChatSession)
          .findOne({ where: { id }, select: ['projectId'] });
        return session?.projectId ?? null;
      }
      case 'AiChatMessage': {
        const msg = await this.dataSource
          .getRepository(AiChatMessage)
          .findOne({ where: { id }, relations: { session: true } });
        return msg?.session?.projectId ?? null;
      }
      default:
        return null;
    }
  }
}
