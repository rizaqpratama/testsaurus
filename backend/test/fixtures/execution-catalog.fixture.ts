import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseTransactionScope } from '../../src/platform/public/database-transaction-scopes';
import { GetExecutionCaseStatesUseCase } from '../../src/test-management/features/get-execution-case-states/get-execution-case-states.use-case';
import { GetCatalogWorkflowsUseCase } from '../../src/test-management/features/get-catalog-workflows/get-catalog-workflows.use-case';
import { GetExecutionCaseContentsUseCase } from '../../src/test-management/features/get-execution-case-contents/get-execution-case-contents.use-case';
import { GetExecutionDefinitionsUseCase } from '../../src/test-management/features/get-execution-definitions/get-execution-definitions.use-case';
import { GetLiveCatalogCasesUseCase } from '../../src/test-management/features/get-live-catalog-cases/get-live-catalog-cases.use-case';
import { GetProjectDispatchConfigurationUseCase } from '../../src/test-management/features/get-project-dispatch-configuration/get-project-dispatch-configuration.use-case';
import { GetProjectLabelUseCase } from '../../src/test-management/features/get-project-label/get-project-label.use-case';
import { GetSuiteDispatchWorkflowsUseCase } from '../../src/test-management/features/get-suite-dispatch-workflows/get-suite-dispatch-workflows.use-case';
import { ListEmbeddedDefinitionsUseCase } from '../../src/test-management/features/list-embedded-definitions/list-embedded-definitions.use-case';
import { ListExecutionPlanTagsUseCase } from '../../src/test-management/features/list-execution-plan-tags/list-execution-plan-tags.use-case';
import { ResolveSuiteWorkflowUseCase } from '../../src/test-management/features/resolve-suite-workflow/resolve-suite-workflow.use-case';
import { ResolveTestSuiteUseCase } from '../../src/test-management/features/resolve-test-suite/resolve-test-suite.use-case';
import { ExecutionCatalogFacade } from '../../src/test-management/public/execution-catalog.facade';

/** Real owner queries over existing consumer test doubles; PostgreSQL verifies the actual lease adapter. */
export function executionCatalogFixture(repositories: Map<any, any>, dataSource: any, manager: any) {
  const participation = new AsyncLocalStorage<boolean>();
  const scope = {} as DatabaseTransactionScope;
  const transactions = {
    current: () => scope,
    within: <T>(token: DatabaseTransactionScope | undefined, work: () => Promise<T>): Promise<T> => participation.run(!!token, work),
  };
  const source = {
    getRepository: (entity: any) => new Proxy({}, {
      get: (_, method: string) => (...args: any[]) => {
        if (participation.getStore()) return manager[method](entity, ...args);
        return (repositories.get(entity) ?? dataSource.getRepository(entity))[method](...args);
      },
    }),
  };
  const catalog = new ExecutionCatalogFacade(
    new GetExecutionDefinitionsUseCase(source as any, transactions),
    new GetExecutionCaseContentsUseCase(source as any, transactions),
    new ListEmbeddedDefinitionsUseCase(source as any, transactions),
    new ResolveTestSuiteUseCase(source as any, transactions),
    new ResolveSuiteWorkflowUseCase(source as any, transactions),
    new GetSuiteDispatchWorkflowsUseCase(source as any, transactions),
    new GetProjectDispatchConfigurationUseCase(source as any, transactions),
    new GetProjectLabelUseCase(source as any, transactions),
    new ListExecutionPlanTagsUseCase(source as any, transactions),
    new GetLiveCatalogCasesUseCase(source as any, transactions),
    new GetCatalogWorkflowsUseCase(source as any, transactions),
    new GetExecutionCaseStatesUseCase(source as any, transactions)
  );
  return { catalog, transactions };
}
