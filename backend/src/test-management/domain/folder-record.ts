import { FolderRecord } from '../public/folder-catalog.types';

export function folderRecord(row: FolderRecord): FolderRecord {
  return { id: row.id, name: row.name, description: row.description, background: row.background,
    projectId: row.projectId, testSuiteId: row.testSuiteId, parentId: row.parentId, position: row.position,
    createdAt: row.createdAt, updatedAt: row.updatedAt };
}
