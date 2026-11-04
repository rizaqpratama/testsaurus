import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { IdentityFacade } from '../identity/public/identity.facade';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { ApiKeyAuthorization as ApiKey } from '../identity/public/identity.types';
import { Scope } from '../common/scopes';
import { Dashboard } from './dashboard.entity';
export interface DashboardRequest {
  user: User;
  apiKeyAuth?: boolean;
  apiKey?: ApiKey;
}
export interface DashboardAccess {
  userId: number;
  scopes: Set<string>;
  allScopes: boolean;
}
@Injectable()
export class DashboardAccessPolicy {
  constructor(private readonly users: IdentityFacade) {}
  async resolve(
    req: DashboardRequest,
    projectId: number,
  ): Promise<DashboardAccess> {
    if (!req.user) throw new UnauthorizedException();
    const roles = req.user.isSuperAdmin
      ? []
      : await this.users.getUserProjectRoles(req.user.id, projectId);
    if (!req.user.isSuperAdmin && !roles.length)
      throw new ForbiddenException('Not a member of this project');
    if (req.apiKeyAuth) {
      if (
        !req.apiKey ||
        (req.apiKey.projectIds !== null &&
          !req.apiKey.projectIds.includes(projectId))
      )
        throw new ForbiddenException('API key cannot access this project');
      return {
        userId: req.user.id,
        scopes: new Set(req.apiKey.scopes),
        allScopes: false,
      };
    }
    return {
      userId: req.user.id,
      scopes: new Set(roles.flatMap((r) => r.scopes ?? [])),
      allScopes: req.user.isSuperAdmin,
    };
  }
  permits(access: DashboardAccess, scopes: string[]) {
    return access.allScopes || scopes.every((s) => access.scopes.has(s));
  }
  canRead(d: Dashboard, a: DashboardAccess) {
    return d.kind === 'project_default' || d.ownerUserId === a.userId;
  }
  canEdit(d: Dashboard, a: DashboardAccess) {
    return d.kind === 'personal'
      ? d.ownerUserId === a.userId
      : this.permits(a, [Scope.MANAGE_PROJECT_DASHBOARDS]);
  }
  capabilities(d: Dashboard, a: DashboardAccess) {
    const canEdit = this.canEdit(d, a) && d.schemaVersion === 1;
    return {
      canEdit,
      canDelete: d.kind === 'personal' && d.ownerUserId === a.userId,
      canCopy: d.schemaVersion === 1,
      canReset: canEdit,
    };
  }
}
