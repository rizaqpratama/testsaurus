import { Folder as ApiFolder, TestCase as ApiTestCase, TestCaseMatch } from '@testsaurus/shared';
import { Folder } from '../../folders/folder.entity';
import { TestCase } from '../../test-cases/test-case.entity';

function folderData(row: Folder): ApiFolder {
  return { id: row.id, name: row.name, description: row.description, background: row.background,
    projectId: row.projectId, testSuiteId: row.testSuiteId, parentId: row.parentId ?? null,
    position: row.position, createdAt: row.createdAt, updatedAt: row.updatedAt,
    ...(row.parent ? { parent: folderData(row.parent) } : {}), children: row.children?.map(folderData) ?? [] };
}

/** Copy only the established shared API data, never a persistence object or relation back-reference. */
export function catalogCaseData(row: TestCase & { match?: TestCaseMatch }): ApiTestCase {
  return { id: row.id, refId: row.refId, title: row.title, content: row.content, description: row.description,
    folderId: row.folderId, projectId: row.projectId, status: row.status, priority: row.priority,
    automationTestCoverage: row.automationTestCoverage, isEmbedded: row.isEmbedded, sequence: row.sequence,
    createdAt: row.createdAt, updatedAt: row.updatedAt, folder: row.folder ? folderData(row.folder) : null,
    tags: row.tags?.map(({ id, name, projectId, color }) => ({ id, name, projectId, color })) ?? [],
    metadata: row.metadata?.map(({ id, key, value }) => ({ id, key, value })) ?? [],
    ...(row.match ? { match: { ...row.match, fields: [...row.match.fields], ...(row.match.tags ? { tags: [...row.match.tags] } : {}) } } : {}) };
}
