import { TestSuiteWorkflow } from '../../test-suites/test-suite-workflow.entity';
import { CatalogWorkflow } from '../public/execution-catalog.types';

export function workflowDefinition(row: TestSuiteWorkflow): CatalogWorkflow {
  return { id: row.id, suiteId: row.suiteId, name: row.name, workflowFile: row.workflowFile,
    githubRepoName: row.githubRepoName, defaultBranch: row.defaultBranch, isDefault: row.isDefault,
    createdAt: row.createdAt, updatedAt: row.updatedAt };
}
