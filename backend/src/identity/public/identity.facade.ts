import { Injectable } from '@nestjs/common';
import { Scope } from './scopes';
import { IdentityPrincipal, ProjectRole, IdentityActor, JiraCredentials, ConfluenceCredentials, CucumberCredentials } from './identity.types';
import { FindUserBySubUseCase } from '../features/find-user-by-sub/find-user-by-sub.use-case';
import { GetProjectRolesUseCase } from '../features/get-project-roles/get-project-roles.use-case';
import { GetMemberProjectIdsUseCase } from '../features/get-member-project-ids/get-member-project-ids.use-case';
import { GetEffectiveScopesUseCase } from '../features/get-effective-scopes/get-effective-scopes.use-case';
import { FindIdentityActorUseCase } from '../features/find-identity-actor/find-identity-actor.use-case';
import { ResolveJiraCredentialsUseCase } from '../features/resolve-jira-credentials/resolve-jira-credentials.use-case';
import { ResolveConfluenceCredentialsUseCase } from '../features/resolve-confluence-credentials/resolve-confluence-credentials.use-case';
import { ResolveCucumberCredentialsUseCase } from '../features/resolve-cucumber-credentials/resolve-cucumber-credentials.use-case';
import { ResolveGithubTokenUseCase } from '../features/resolve-github-token/resolve-github-token.use-case';

@Injectable()
export class IdentityFacade {
  constructor(
    private readonly findByAuth0SubOperation: FindUserBySubUseCase,
    private readonly getUserProjectRolesOperation: GetProjectRolesUseCase,
    private readonly getUserProjectIdsOperation: GetMemberProjectIdsUseCase,
    private readonly getUserEffectiveScopesOperation: GetEffectiveScopesUseCase,
    private readonly findActorByIdOperation: FindIdentityActorUseCase,
    private readonly resolveJiraCredentialsOperation: ResolveJiraCredentialsUseCase,
    private readonly resolveConfluenceCredentialsOperation: ResolveConfluenceCredentialsUseCase,
    private readonly resolveCucumberCredentialsOperation: ResolveCucumberCredentialsUseCase,
    private readonly resolveGithubTokenOperation: ResolveGithubTokenUseCase
  ) {}

  findByAuth0Sub(sub: string): Promise<IdentityPrincipal | null> {
    return this.findByAuth0SubOperation.execute({ sub });
  }

  getUserProjectRoles(userId: number, projectId: number): Promise<ProjectRole[]> {
    return this.getUserProjectRolesOperation.execute({ userId, projectId });
  }

  getUserProjectIds(userId: number): Promise<number[]> {
    return this.getUserProjectIdsOperation.execute({ userId });
  }

  getUserEffectiveScopes(userId: number): Promise<Set<Scope>> {
    return this.getUserEffectiveScopesOperation.execute({ userId });
  }

  findActorById(userId: number): Promise<IdentityActor | null> {
    return this.findActorByIdOperation.execute({ userId });
  }

  resolveJiraCredentials(userId: number): Promise<JiraCredentials | null> {
    return this.resolveJiraCredentialsOperation.execute({ userId });
  }

  resolveConfluenceCredentials(userId: number): Promise<ConfluenceCredentials | null> {
    return this.resolveConfluenceCredentialsOperation.execute({ userId });
  }

  resolveCucumberCredentials(userId: number): Promise<CucumberCredentials | null> {
    return this.resolveCucumberCredentialsOperation.execute({ userId });
  }

  resolveGithubToken(userId: number): Promise<string | null> {
    return this.resolveGithubTokenOperation.execute({ userId });
  }
}
