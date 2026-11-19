/** Plain catalog data used to capture immutable execution snapshots. */
export interface CatalogFolderBackground {
  id: number;
  testSuiteId: number;
  background?: string;
  parent?: CatalogFolderBackground | null;
}
export interface ExecutionTestDefinition {
  id: number;
  refId: string;
  title: string;
  content: string;
  projectId: number;
  isEmbedded: boolean;
  folderId: number | null;
  folder?: CatalogFolderBackground | null;
  tags?: Array<{ id: number; name: string; color: string }>;
}
export interface SuiteSelection { id?: number; projectId?: number; defaultOnly?: boolean; }
export interface CatalogSuite { id: number; name: string; }
export interface CatalogWorkflow {
  id: number;
  suiteId: number;
  name: string;
  workflowFile: string;
  githubRepoName: string | null;
  defaultBranch: string | null;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export interface ProjectDispatchConfiguration { id: number; githubRepoOwner: string | null; }
/** A case as Execution's Trash scope review sees it; `deletedAt` is set while the case is in Trash. */
export interface ExecutionCaseState {
  id: number;
  refId: string;
  title: string;
  projectId: number;
  isEmbedded: boolean;
  deletedAt: Date | null;
  testSuiteId: number | null;
  content?: string;
}
