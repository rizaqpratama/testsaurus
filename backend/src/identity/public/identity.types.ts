import { Scope } from './scopes';

export interface IdentityActor { id: number | null; sub: string | null; }
export interface IdentityPrincipal {
  id: number; auth0Sub: string; email: string; name: string; picture: string | null;
  isSuperAdmin: boolean; createdAt: Date; updatedAt: Date;
}
export interface ProjectRole {
  id: number; name: string; description: string | null; scopes: Scope[];
  isSystem: boolean; createdAt: Date; updatedAt: Date;
}
export interface JiraCredentials { token: string; userEmail: string; }
export interface ConfluenceCredentials { token: string; baseUrl: string; email: string | null; }
export interface CucumberCredentials { accessToken: string; clientId: string; uid: string; }

export interface ApiKeyAuthorization {
  id: number;
  scopes: Scope[];
  projectIds: number[] | null;
}
