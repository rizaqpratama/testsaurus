import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { TestCase as ApiTestCase } from '@testsaurus/shared';
import { catalogCaseData } from '../domain/catalog-case-data';
import { invalidateTestCaseCaches } from '../domain/test-case-cache';
import { TestCaseSearch } from '../domain/test-case-search';
import { CreateEmbeddedScenarioUseCase } from '../features/create-embedded-scenario/create-embedded-scenario.use-case';
import { CreateRootTestCaseUseCase } from '../features/create-root-test-case/create-root-test-case.use-case';
import { CreateTestCaseUseCase } from '../features/create-test-case/create-test-case.use-case';
import { DeleteTestCaseUseCase } from '../features/delete-test-case/delete-test-case.use-case';
import { FindRunnableCatalogCaseUseCase } from '../features/find-runnable-catalog-case/find-runnable-catalog-case.use-case';
import { GetTestCaseUseCase } from '../features/get-test-case/get-test-case.use-case';
import { UpdateTestCaseUseCase } from '../features/update-test-case/update-test-case.use-case';
import { CatalogCaseActor, CatalogCaseCreateInput, CatalogCaseSearchInput, CatalogCaseUpdateInput, RunnableCatalogCase } from './catalog-cases.types';

/** Plain catalog operations for Intelligence, import and maintenance consumers. */
@Injectable()
export class CatalogCasesFacade {
  constructor(private readonly queries: TestCaseSearch, private readonly lookup: GetTestCaseUseCase,
    private readonly folderCreation: CreateTestCaseUseCase, private readonly embeddedCreation: CreateEmbeddedScenarioUseCase,
    private readonly rootCreation: CreateRootTestCaseUseCase, private readonly updateCase: UpdateTestCaseUseCase,
    private readonly deletion: DeleteTestCaseUseCase, @Inject(CACHE_MANAGER) private readonly cache: Cache, private readonly runnable: FindRunnableCatalogCaseUseCase) {}

  findRunnable(projectId: number, selection: { id: number } | { refId: string }): Promise<RunnableCatalogCase | null> {
    return this.runnable.execute({ projectId, selection });
  }
  async findOne(id: number): Promise<ApiTestCase> { return catalogCaseData(await this.lookup.execute({ id })); }
  async findByFolder(folderId: number, query: CatalogCaseSearchInput): Promise<{ data: ApiTestCase[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const result = await this.queries.search({ ...query, folderId }, null);
    return { data: result.data.map(catalogCaseData), meta: { ...result.meta } };
  }
  async create(folderId: number, dto: CatalogCaseCreateInput, actor?: CatalogCaseActor): Promise<ApiTestCase> {
    return catalogCaseData(await this.folderCreation.execute({ folderId, dto, actor }));
  }
  async createEmbedded(projectId: number, dto: CatalogCaseCreateInput, actor?: CatalogCaseActor): Promise<ApiTestCase> {
    return catalogCaseData(await this.embeddedCreation.execute({ projectId, dto, actor }));
  }
  async createInProjectRoot(projectId: number, dto: CatalogCaseCreateInput, actor?: CatalogCaseActor): Promise<ApiTestCase> {
    return catalogCaseData(await this.rootCreation.execute({ projectId, dto, actor }));
  }
  async update(id: number, dto: CatalogCaseUpdateInput, actor?: CatalogCaseActor, auditExtras?: Record<string, unknown>): Promise<ApiTestCase> {
    return catalogCaseData(await this.updateCase.execute({ id, dto, actor, auditExtras }));
  }
  remove(id: number, actor?: CatalogCaseActor): Promise<void> { return this.deletion.execute({ id, actor }); }
  invalidateProjectCaches(projectId: number): Promise<void> { return invalidateTestCaseCaches(this.cache, projectId); }
}
