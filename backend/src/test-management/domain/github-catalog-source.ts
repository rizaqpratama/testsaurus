import { TestDataProfileSummary } from '@testsaurus/shared';
export const GITHUB_CATALOG_SOURCE: unique symbol = Symbol('GithubCatalogSource');
export interface GithubDiscoveryAccess { projectId: number; owner: string; token: string; }
export interface GithubCatalogSource {
  listRepos(access: GithubDiscoveryAccess): Promise<Array<{ name: string; fullName: string; owner: string; private: boolean }>>;
  listWorkflows(access: GithubDiscoveryAccess, repoName: string, ref?: string): Promise<Array<{ id: number; name: string; path: string; state: string }>>;
  listBranches(access: GithubDiscoveryAccess, repoName: string): Promise<Array<{ name: string; commitSha: string; protected: boolean }>>;
  listTestDataProfiles(access: GithubDiscoveryAccess, repoName: string, ref?: string): Promise<TestDataProfileSummary[]>;
}
