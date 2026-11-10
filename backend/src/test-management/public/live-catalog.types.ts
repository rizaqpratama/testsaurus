import { TestCaseAutomationCoverage, TestCasePriority, TestCaseStatus } from '@testsaurus/shared';

/** Live values formerly hydrated through an Execution -> catalog ORM relation. */
export interface LiveCatalogFolder {
  id: number; name: string; description: string | null; background: string | null;
  projectId: number; testSuiteId: number; parentId: number | null; position: number;
  createdAt: Date; updatedAt: Date; parent?: LiveCatalogFolder | null;
}
export interface LiveCatalogCase {
  id: number; refId: string; title: string; content: string; description: string | null;
  folderId: number | null; projectId: number; status: TestCaseStatus; priority: TestCasePriority;
  automationTestCoverage: TestCaseAutomationCoverage; isEmbedded: boolean; sequence: number;
  createdAt: Date; updatedAt: Date; folder: LiveCatalogFolder | null;
  /** Trash metadata, kept so the projection stays identical to the entity JSON the run screens receive. */
  deletedAt: Date | null; deletedById: number | null; deletedFolderPath: string | null; trashBatchId: string | null;
}
