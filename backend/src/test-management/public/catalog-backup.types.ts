import { TestCasePriority, TestCaseStatus } from '@testsaurus/shared';

export interface CatalogProjectRestoreSettings {
  id?: number; name: string; slug: string; description: string | null; color: string;
  tcPrefix: string | null; nextRefNumber: number;
}
export interface CatalogBackupProject extends CatalogProjectRestoreSettings { id: number; githubRepoOwner: string | null; }
export interface CatalogBackupFolder {
  id: number; name: string; description: string | null; background: string | null;
  parentId: number | null; position: number;
}
export interface CatalogBackupTag { id: number; name: string; color?: string | null; }
export interface CatalogBackupCase {
  id: number; refId: string | null; title: string; content: string; description?: string | null;
  folderId: number | null; status: TestCaseStatus; priority: TestCasePriority;
  isEmbedded: boolean; sequence?: number;
  metadata?: Array<{ key: string; value: string }>; tagIds?: number[];
}
export interface CatalogBackupData {
  folders: CatalogBackupFolder[]; tags: CatalogBackupTag[]; testCases: CatalogBackupCase[];
}
export type CatalogRestoreIds = Array<{ sourceId: number; targetId: number }>;
export interface CatalogRestorePreparation { testSuiteId: number; folderIds: CatalogRestoreIds; tagIds: CatalogRestoreIds; }
