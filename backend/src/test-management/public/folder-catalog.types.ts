export interface FolderRecord {
  id: number;
  name: string;
  description?: string;
  background?: string;
  projectId: number;
  testSuiteId: number;
  parentId: number | null;
  position: number;
  createdAt: Date;
  updatedAt: Date;
}
export interface FolderNode extends FolderRecord { children: FolderNode[]; }
export interface CreateCatalogFolder {
  name: string;
  testSuiteId?: number;
  parentId?: number;
  position?: number;
  description?: string;
  background?: string;
}
export interface CatalogFolderActor { id: number | null; sub: string | null; }
