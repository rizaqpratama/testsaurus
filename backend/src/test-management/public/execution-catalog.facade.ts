import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { GetCatalogWorkflowsUseCase } from '../features/get-catalog-workflows/get-catalog-workflows.use-case';
import { GetExecutionCaseContentsUseCase } from '../features/get-execution-case-contents/get-execution-case-contents.use-case';
import { GetExecutionCaseStatesUseCase } from '../features/get-execution-case-states/get-execution-case-states.use-case';
import { GetExecutionDefinitionsUseCase } from '../features/get-execution-definitions/get-execution-definitions.use-case';
import { GetLiveCatalogCasesUseCase } from '../features/get-live-catalog-cases/get-live-catalog-cases.use-case';
import { GetProjectDispatchConfigurationUseCase } from '../features/get-project-dispatch-configuration/get-project-dispatch-configuration.use-case';
import { GetProjectLabelUseCase } from '../features/get-project-label/get-project-label.use-case';
import { GetSuiteDispatchWorkflowsUseCase } from '../features/get-suite-dispatch-workflows/get-suite-dispatch-workflows.use-case';
import { ListEmbeddedDefinitionsUseCase } from '../features/list-embedded-definitions/list-embedded-definitions.use-case';
import { ListExecutionPlanTagsUseCase } from '../features/list-execution-plan-tags/list-execution-plan-tags.use-case';
import { ResolveSuiteWorkflowUseCase } from '../features/resolve-suite-workflow/resolve-suite-workflow.use-case';
import { ResolveTestSuiteUseCase } from '../features/resolve-test-suite/resolve-test-suite.use-case';
import { CatalogSuite, CatalogWorkflow, ExecutionCaseState, ExecutionTestDefinition, ProjectDispatchConfiguration, SuiteSelection } from './execution-catalog.types';
import { LiveCatalogCase } from './live-catalog.types';

@Injectable()
export class ExecutionCatalogFacade {
  constructor(private readonly definitions: GetExecutionDefinitionsUseCase,
    private readonly contents: GetExecutionCaseContentsUseCase,
    private readonly embedded: ListEmbeddedDefinitionsUseCase,
    private readonly suites: ResolveTestSuiteUseCase,
    private readonly workflows: ResolveSuiteWorkflowUseCase,
    private readonly dispatchWorkflows: GetSuiteDispatchWorkflowsUseCase,
    private readonly projects: GetProjectDispatchConfigurationUseCase,
    private readonly labels: GetProjectLabelUseCase,
    private readonly planTags: ListExecutionPlanTagsUseCase, private readonly liveCases: GetLiveCatalogCasesUseCase, private readonly workflowBatch: GetCatalogWorkflowsUseCase,
    private readonly caseStateReader: GetExecutionCaseStatesUseCase) {}

  workflowDefinitions(ids: number[], scope?: DatabaseTransactionScope): Promise<CatalogWorkflow[]> {
    return this.workflowBatch.execute({ ids, scope });
  }
  liveDefinitions(ids: number[], parentDepth: 0 | 2 = 0, scope?: DatabaseTransactionScope): Promise<LiveCatalogCase[]> {
    return this.liveCases.execute({ ids, parentDepth, scope });
  }
  caseStates(ids: number[], options?: { withContent?: boolean }, scope?: DatabaseTransactionScope): Promise<ExecutionCaseState[]> {
    return this.caseStateReader.execute({ ids, withContent: options?.withContent, scope });
  }
  snapshots(ids: number[], scope?: DatabaseTransactionScope): Promise<ExecutionTestDefinition[]> { return this.definitions.execute({ ids, snapshot: true, scope }); }
  runnableDefinitions(ids: number[], scope?: DatabaseTransactionScope): Promise<ExecutionTestDefinition[]> { return this.definitions.execute({ ids, scope }); }
  caseContents(ids: number[]): Promise<Array<{ id: number; content: string }>> { return this.contents.execute({ ids }); }
  embeddedDefinitions(projectId: number, options?: { includeTrashed?: boolean }): Promise<Array<{ title: string; content: string }>> { return this.embedded.execute({ projectId, includeTrashed: options?.includeTrashed }); }
  suite(selection: SuiteSelection): Promise<CatalogSuite | null> { return this.suites.execute({ selection }); }
  workflow(id: number, suiteId?: number, scope?: DatabaseTransactionScope): Promise<CatalogWorkflow | null> { return this.workflows.execute({ id, suiteId, scope }); }
  suiteWorkflows(suiteId: number): Promise<CatalogWorkflow[]> { return this.dispatchWorkflows.execute({ suiteId }); }
  projectDispatchConfiguration(projectId: number, scope?: DatabaseTransactionScope): Promise<ProjectDispatchConfiguration | null> { return this.projects.execute({ projectId, scope }); }
  projectLabel(projectId: number): Promise<{ id: number; name: string } | null> { return this.labels.execute({ projectId }); }
  tagsForExecutionPlan(projectId: number): Promise<Array<{ id: number; name: string }>> { return this.planTags.execute({ projectId }); }
}
