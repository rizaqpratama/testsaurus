import { Folder } from '../../folders/folder.entity';
import { TestCase } from '../../test-cases/test-case.entity';
import { CatalogFolderBackground, ExecutionTestDefinition } from '../public/execution-catalog.types';

export const EXECUTION_SNAPSHOT_RELATIONS = ['tags', 'folder', 'folder.parent', 'folder.parent.parent', 'folder.parent.parent.parent'];
function folderBackground(folder: Folder | null | undefined): CatalogFolderBackground | null | undefined {
  if (!folder) return folder;
  return { id: folder.id, testSuiteId: folder.testSuiteId, background: folder.background, parent: folderBackground(folder.parent) };
}
export function executionDefinition(row: TestCase): ExecutionTestDefinition {
  return { id: row.id, refId: row.refId, title: row.title, content: row.content,
    projectId: row.projectId, isEmbedded: row.isEmbedded, folderId: row.folderId,
    folder: folderBackground(row.folder), tags: row.tags?.map(({ id, name, color }) => ({ id, name, color })) };
}
