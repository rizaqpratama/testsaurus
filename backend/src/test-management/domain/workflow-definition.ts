import { CatalogWorkflow } from '../public/execution-catalog.types';
import { TestSuiteWorkflow } from './test-suite-workflow.entity';

export function workflowDefinition(row: TestSuiteWorkflow): CatalogWorkflow {
  return { id: row.id, suiteId: row.suiteId, name: row.name, workflowFile: row.workflowFile,
    githubRepoName: row.githubRepoName, defaultBranch: row.defaultBranch, isDefault: row.isDefault,
    createdAt: row.createdAt, updatedAt: row.updatedAt };
}
