import { Folder } from '../../folders/folder.entity';

export function snapshotFolder(f: Folder): Record<string, any> {
  return {
    name: f.name,
    description: f.description ?? null,
    background: f.background ?? null,
    parentId: f.parentId ?? null,
    testSuiteId: f.testSuiteId,
    position: f.position,
    projectId: f.projectId,
  };
}
