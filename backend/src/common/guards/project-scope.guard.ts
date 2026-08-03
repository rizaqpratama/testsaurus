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
    if (!projectId) throw new ForbiddenException('Cannot resolve project');

    // ── API key auth: use the key's embedded scopes and projectIds ─────────
    if ((req as any)[API_KEY_AUTH_FLAG] === true) {
      const apiKey: ApiKey = (req as any)[API_KEY_REQUEST_KEY];
      if (apiKey.projectIds !== null && !apiKey.projectIds.includes(projectId)) {
        throw new ForbiddenException('API key does not have access to this project');
      }
      const hasAnyScope = meta.scopes.some((scope) => apiKey.scopes.includes(scope));
      if (!hasAnyScope) {
        throw new ForbiddenException(`API key requires any of scopes: ${meta.scopes.join(', ')}`);
      }
      return true;
    }

    // ── JWT auth: use role-based scopes from DB ────────────────────────────
    if (user.isSuperAdmin) return true;

    const roles = await this.usersService.getUserProjectRoles(user.id, projectId);
    if (!roles.length) throw new ForbiddenException('Not a member of this project');

    const scopes = new Set(roles.flatMap((r) => r.scopes ?? []));
    const hasAnyScope = meta.scopes.some((scope) => scopes.has(scope));
    if (!hasAnyScope) {
      throw new ForbiddenException(`Requires any of scopes: ${meta.scopes.join(', ')}`);
    }
    return true;
  }

  private async resolveProjectId(req: any, meta: ScopeMeta): Promise<number | null> {
    const params = req.params ?? {};

    if (params.projectId) return Number(params.projectId);

    if (params.folderId) {
      const f = await this.dataSource
        .getRepository(Folder)
        .findOne({ where: { id: Number(params.folderId) }, select: ['projectId'] });
      return f?.projectId ?? null;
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
