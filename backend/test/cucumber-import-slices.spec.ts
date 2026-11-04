import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { vi } from 'vitest';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { SystemIntegrationCredentialsFacade } from '../src/identity/public/system-integration-credentials.facade';
import { CucumberStudioClient } from '../src/test-management/adapters/cucumber-studio.client';
import { CucumberDestination } from '../src/test-management/domain/cucumber-destination';
import { CucumberMigrationSkip } from '../src/test-management/domain/cucumber-migration-skip.entity';
import { CucumberMigrationState } from '../src/test-management/domain/cucumber-migration-state';
import { CucumberScenarioText } from '../src/test-management/domain/cucumber-scenario-text';
import { CucumberScenariosQuery } from '../src/test-management/domain/cucumber-scenarios-query';
import { CUCUMBER_SOURCE } from '../src/test-management/domain/cucumber-source';
import { CucumberSourceCatalog } from '../src/test-management/domain/cucumber-source-catalog';
import { Folder } from '../src/test-management/domain/folder.entity';
import { TestCaseMetadata } from '../src/test-management/domain/test-case-metadata.entity';
import { TestCase } from '../src/test-management/domain/test-case.entity';
import { TestSuite } from '../src/test-management/domain/test-suite.entity';
import { CreateCucumberMigrationSkipUseCase } from '../src/test-management/features/create-cucumber-migration-skip/create-cucumber-migration-skip.use-case';
import { ImportCucumberScenariosUseCase } from '../src/test-management/features/import-cucumber-scenarios/import-cucumber-scenarios.use-case';
import { ListCucumberFoldersUseCase } from '../src/test-management/features/list-cucumber-folders/list-cucumber-folders.use-case';
import { ListCucumberScenariosUseCase } from '../src/test-management/features/list-cucumber-scenarios/list-cucumber-scenarios.use-case';
import { RemoveCucumberMigrationSkipUseCase } from '../src/test-management/features/remove-cucumber-migration-skip/remove-cucumber-migration-skip.use-case';
import { SyncCucumberFoldersUseCase } from '../src/test-management/features/sync-cucumber-folders/sync-cucumber-folders.use-case';
import { CatalogCasesFacade } from '../src/test-management/public/catalog-cases.facade';
import { FolderCatalogFacade } from '../src/test-management/public/folder-catalog.facade';

const actor = { id: 1, sub: 'auth0|123' };

const scenario = (id: string, overrides: any = {}) => ({
  id,
  name: `Scenario ${id}`,
  description: '',
  folderId: 'fld-1',
  folderName: 'Folder',
  content: 'Scenario: Test',
  priority: null,
  tags: [],
  ...overrides,
});

const mockFolderRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn((f) => Promise.resolve({ ...f, id: f.id ?? 100 })),
  create: vi.fn((d) => ({ ...d })),
});

const mockTestSuiteRepo = () => ({
  findOne: vi.fn(),
});

const mockMetaRepo = () => ({
  createQueryBuilder: vi.fn(() => ({
    innerJoin: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getRawMany: vi.fn().mockResolvedValue([]),
  })),
});

const mockSkipRepo = () => ({
  find: vi.fn().mockResolvedValue([]),
  findOne: vi.fn().mockResolvedValue(null),
});

const mockTestCasesService = () => ({
  create: vi.fn().mockResolvedValue({ id: 1 }),
  createInProjectRoot: vi.fn().mockResolvedValue({ id: 1 }),
  createEmbedded: vi.fn().mockResolvedValue({ id: 1 }),
});

const mockUsersService = () => ({
  resolveCucumberCredentials: vi.fn().mockResolvedValue(null),
});

const mockCache = () => ({
  get: vi.fn().mockImplementation((key: string) => {
    if (key.startsWith('cucumber:raw:')) {
      return Promise.resolve({ data: [], included: [] });
    }
    return Promise.resolve(null);
  }),
  set: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
});

const mockFolderCatalogFacade = () => ({
  create: vi.fn().mockImplementation((projectId: number, dto: any) =>
    Promise.resolve({ id: Math.floor(Math.random() * 1000) + 100, projectId, ...dto }),
  ),
});

const mockConfigService = () => ({
  get: vi.fn((key: string) => {
    if (key === 'CUCUMBER_ACCESS_TOKEN') return 'token';
    if (key === 'CUCUMBER_CLIENT_ID') return 'client';
    if (key === 'CUCUMBER_UID') return 'uid';
    return null;
  }),
});

describe('CucumberImportService', () => {
  let service: any;
  let sourceCatalog: CucumberSourceCatalog;
  let scenariosQuery: CucumberScenariosQuery;
  let folderRepo: ReturnType<typeof mockFolderRepo>;
  let testSuiteRepo: ReturnType<typeof mockTestSuiteRepo>;
  let testCasesService: ReturnType<typeof mockTestCasesService>;
  let foldersService: ReturnType<typeof mockFolderCatalogFacade>;

  beforeEach(async () => {
    folderRepo = mockFolderRepo();
    testSuiteRepo = mockTestSuiteRepo();
    const metaRepo = mockMetaRepo();
    const skipRepo = mockSkipRepo();
    testCasesService = mockTestCasesService();
    foldersService = mockFolderCatalogFacade();
    const usersService = mockUsersService();
    const cache = mockCache();
    const configService = mockConfigService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [SystemIntegrationCredentialsFacade,
        { provide: CUCUMBER_SOURCE, useClass: CucumberStudioClient }, CucumberSourceCatalog, CucumberScenarioText, CucumberMigrationState, CucumberDestination, CucumberScenariosQuery, ListCucumberFoldersUseCase, ListCucumberScenariosUseCase, ImportCucumberScenariosUseCase, SyncCucumberFoldersUseCase, CreateCucumberMigrationSkipUseCase, RemoveCucumberMigrationSkipUseCase,
        { provide: getRepositoryToken(Folder), useValue: folderRepo },
        { provide: getRepositoryToken(TestSuite), useValue: testSuiteRepo },
        { provide: getRepositoryToken(TestCaseMetadata), useValue: metaRepo },
        { provide: getRepositoryToken(CucumberMigrationSkip), useValue: skipRepo },
        { provide: getRepositoryToken(TestCase), useValue: {} },
        { provide: CatalogCasesFacade, useValue: testCasesService },
        { provide: FolderCatalogFacade, useValue: foldersService },
        { provide: IdentityFacade, useValue: usersService },
        { provide: CACHE_MANAGER, useValue: cache },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    sourceCatalog = module.get(CucumberSourceCatalog);
    scenariosQuery = module.get(CucumberScenariosQuery);
    service = { metaRepo };
    for (const instance of [sourceCatalog, scenariosQuery, module.get(CucumberScenarioText), module.get(CucumberMigrationState), module.get(CucumberDestination)]) {
      for (const name of Object.getOwnPropertyNames(Object.getPrototypeOf(instance)).filter((name) => name !== 'constructor')) service[name] = instance[name].bind(instance);
    }
    service.isEnabled = (userId?: number) => module.get(CUCUMBER_SOURCE).isEnabled(userId);
    service.listFolders = (cucumberProjectId: any, parentFolderId: any, testsaurusProjectId: any, userId: any) => module.get(ListCucumberFoldersUseCase).execute({ cucumberProjectId, parentFolderId, testsaurusProjectId, userId });
    service.listScenarios = (cucumberProjectId: any, options: any) => module.get(ListCucumberScenariosUseCase).execute({ cucumberProjectId, options });
    service.importScenarios = (testsaurusProjectId: any, body: any, actor: any) => module.get(ImportCucumberScenariosUseCase).execute({ testsaurusProjectId, body, actor });
    service.syncFolderStructure = (testsaurusProjectId: any, body: any, userId: any) => module.get(SyncCucumberFoldersUseCase).execute({ testsaurusProjectId, body, userId });
    service.createSkip = (testsaurusProjectId: any, body: any, actor: any) => module.get(CreateCucumberMigrationSkipUseCase).execute({ testsaurusProjectId, body, actor });
    service.removeSkip = (testsaurusProjectId: any, body: any) => module.get(RemoveCucumberMigrationSkipUseCase).execute({ testsaurusProjectId, body });

  });

  it('creates the destination base folder before mirroring cucumber folders', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.findOne.mockResolvedValue({ id: 21, projectId: 10, testSuiteId: 4, name: 'Parent', parentId: null });
    folderRepo.find.mockResolvedValue([]);
    folderRepo.save.mockImplementation((f) => Promise.resolve({ ...f, id: 100 }));

    await service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'selected-scenarios',
      testSuiteId: 4,
      destinationParentFolderId: 21,
      destinationNewFolderName: 'Imported from Cucumber',
      scenarios: [scenario('scn-1')],
      scenarioFolderPaths: { 'scn-1': ['Checkout', 'Refunds'] },
    } as any, actor);

    expect(folderRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Imported from Cucumber',
      parentId: 21,
      testSuiteId: 4,
    }));
    expect(testCasesService.create).toHaveBeenCalledWith(
      100,
      expect.objectContaining({
        title: 'Scenario scn-1',
        content: 'Scenario: Test',
        status: 'draft',
        priority: 'medium',
        automationTestCoverage: 'manual',
        metadata: expect.arrayContaining([
          expect.objectContaining({ key: 'cucumberStudioId', value: 'scn-1' }),
          expect.objectContaining({ key: 'cucumberStudioProjectId', value: 'proj-1' }),
        ]),
      }),
      actor,
    );
  });

  it('reuses an existing same-name folder under the same parent', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.findOne
      .mockResolvedValueOnce({ id: 21, projectId: 10, testSuiteId: 4, name: 'Parent', parentId: null })
      .mockResolvedValueOnce({ id: 50, projectId: 10, testSuiteId: 4, name: 'Imported from Cucumber', parentId: 21 });
    folderRepo.find.mockImplementation(({ where }: any) => {
      if (where?.parentId === 21) return [{ id: 50, projectId: 10, testSuiteId: 4, name: 'Imported from Cucumber', parentId: 21 }];
      if (where?.parentId === 50) return [{ id: 51, projectId: 10, testSuiteId: 4, name: 'Checkout', parentId: 50 }];
      return [];
    });
    folderRepo.save.mockImplementation((f) => Promise.resolve({ ...f, id: f.id ?? 200 }));

    const result = await service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'selected-scenarios',
      testSuiteId: 4,
      destinationParentFolderId: 21,
      destinationNewFolderName: 'Imported from Cucumber',
      scenarios: [scenario('scn-1')],
      scenarioFolderPaths: { 'scn-1': ['Checkout'] },
    } as any, actor);

    expect(result.foldersReused).toBeGreaterThan(0);
    expect(testCasesService.create).toHaveBeenCalledWith(
      51,
      expect.objectContaining({
        title: 'Scenario scn-1',
        content: 'Scenario: Test',
        status: 'draft',
        priority: 'medium',
        automationTestCoverage: 'manual',
        metadata: expect.arrayContaining([
          expect.objectContaining({ key: 'cucumberStudioId', value: 'scn-1' }),
          expect.objectContaining({ key: 'cucumberStudioProjectId', value: 'proj-1' }),
        ]),
      }),
      actor,
    );
  });

  it('validates that the suite belongs to the project', async () => {
    testSuiteRepo.findOne.mockResolvedValue(null);

    await expect(service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'selected-scenarios',
      testSuiteId: 404,
      scenarios: [scenario('scn-1')],
      scenarioFolderPaths: { 'scn-1': ['Checkout'] },
    } as any, actor)).rejects.toThrow(NotFoundException);
  });

  it('imports every scenario inside a chosen cucumber subtree', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.find.mockResolvedValue([]);
    let nextFolderId = 100;
    folderRepo.save.mockImplementation((f) => Promise.resolve({ ...f, id: f.id ?? nextFolderId++ }));

    vi.spyOn(sourceCatalog, 'getAllFolders').mockResolvedValue([
      { id: 'root', type: 'folders', attributes: { name: 'Root' }, relationships: { parent: { data: null } } },
      { id: 'child', type: 'folders', attributes: { name: 'Child' }, relationships: { parent: { data: { id: 'root', type: 'folders' } } } },
    ]);

    vi.spyOn(scenariosQuery, 'listScenarios').mockImplementation(async (_projectId: string, options: any) => {
      const folderId = options?.folderId;
      if (folderId === 'root') {
        return {
          data: [
            { id: 'scn-1', name: 'Scenario 1', description: '', folderId: 'root', folderName: 'Root', content: 'Given...', priority: null, tags: [] },
          ],
          meta: { total: 1, page: 1, perPage: 50, pages: 1 },
        } as any;
      }
      if (folderId === 'child') {
        return {
          data: [
            { id: 'scn-2', name: 'Scenario 2', description: '', folderId: 'child', folderName: 'Child', content: 'When...', priority: null, tags: [] },
          ],
          meta: { total: 1, page: 1, perPage: 50, pages: 1 },
        } as any;
      }
      return { data: [], meta: { total: 0, page: 1, perPage: 50, pages: 1 } } as any;
    });

    const result = await service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'whole-folder-tree',
      testSuiteId: 4,
      sourceFolderId: 'root',
      scenarios: [],
    } as any, actor);

    expect(result.testCasesImported).toBe(2);
    expect(result.foldersCreated).toBeGreaterThan(0);
    expect(result.folderIds.length).toBeGreaterThanOrEqual(2);
    // Verify folder hierarchy: Root parent should be destinationBase (null here)
    // Child folder should have Root as parent
    const saveReturns = await Promise.all(folderRepo.save.mock.results.map((r) => r.value));
    const rootFolder = saveReturns.find((f) => f.name === 'Root');
    const childFolder = saveReturns.find((f) => f.name === 'Child');
    expect(rootFolder).toBeDefined();
    expect(childFolder).toBeDefined();
    expect(childFolder.parentId).toBe(rootFolder.id);
  });

  it('groups selected scenarios by mirrored folder path', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.find.mockResolvedValue([]);
    let nextFolderId = 200;
    folderRepo.save.mockImplementation((f) => Promise.resolve({ ...f, id: f.id ?? nextFolderId++ }));

    const result = await service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'selected-scenarios',
      testSuiteId: 4,
      scenarios: [
        { id: 'a', name: 'Scenario A', description: '', folderId: 'f1', folderName: 'Checkout', content: 'Given...', priority: null, tags: [] },
        { id: 'b', name: 'Scenario B', description: '', folderId: 'f1', folderName: 'Checkout', content: 'When...', priority: null, tags: [] },
      ],
      scenarioFolderPaths: {
        a: ['Checkout', 'Refunds'],
        b: ['Checkout', 'Refunds'],
      },
    } as any, actor);

    expect(result.testCasesImported).toBe(2);
    expect(result.foldersCreated).toBe(2); // Checkout and Refunds
    // Both scenarios should share the same leaf folder
  const createCalls = testCasesService.create.mock.calls;
  expect(createCalls.length).toBe(2);
  expect(createCalls[0][0]).toBe(createCalls[1][0]);
  });

  it('preserves nested hierarchy when syncing folders from attribute-based parent ids', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.find.mockResolvedValue([]);

    vi.spyOn(sourceCatalog, 'getAllFolders').mockResolvedValue([
      { id: 'root', type: 'folders', attributes: { name: 'Root', parent_id: null } },
      { id: 'child', type: 'folders', attributes: { name: 'Child', parent_id: 'root' } },
      { id: 'leaf', type: 'folders', attributes: { name: 'Leaf', parent_id: 'child' } },
    ]);

    let nextFolderId = 500;
    foldersService.create.mockImplementation(async (projectId: number, dto: any) => ({
      id: nextFolderId++,
      projectId,
      ...dto,
    }));

    const result = await service.syncFolderStructure(10, {
      cucumberProjectId: 'proj-1',
      testSuiteId: 4,
    } as any);

    expect(result.foldersCreated).toBe(3);
    expect(foldersService.create).toHaveBeenNthCalledWith(1, 10, expect.objectContaining({
      name: 'Root',
      testSuiteId: 4,
      parentId: undefined,
    }));
    expect(foldersService.create).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({
      name: 'Child',
      testSuiteId: 4,
      parentId: 500,
    }));
    expect(foldersService.create).toHaveBeenNthCalledWith(3, 10, expect.objectContaining({
      name: 'Leaf',
      testSuiteId: 4,
      parentId: 501,
    }));
  });

  it('preserves nested hierarchy when syncing folders from cucumber parent-id attributes', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.find.mockResolvedValue([]);

    vi.spyOn(sourceCatalog, 'getAllFolders').mockResolvedValue([
      { id: '1', type: 'folders', attributes: { name: 'Root', 'parent-id': null } },
      { id: '2', type: 'folders', attributes: { name: 'Child', 'parent-id': 1 } },
      { id: '3', type: 'folders', attributes: { name: 'Leaf', 'parent-id': 2 } },
    ]);

    let nextFolderId = 600;
    foldersService.create.mockImplementation(async (projectId: number, dto: any) => ({
      id: nextFolderId++,
      projectId,
      ...dto,
    }));

    const result = await service.syncFolderStructure(10, {
      cucumberProjectId: 'proj-1',
      testSuiteId: 4,
    } as any);

    expect(result.foldersCreated).toBe(3);
    expect(foldersService.create).toHaveBeenNthCalledWith(1, 10, expect.objectContaining({
      name: 'Root',
      testSuiteId: 4,
      parentId: undefined,
    }));
    expect(foldersService.create).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({
      name: 'Child',
      testSuiteId: 4,
      parentId: 600,
    }));
    expect(foldersService.create).toHaveBeenNthCalledWith(3, 10, expect.objectContaining({
      name: 'Leaf',
      testSuiteId: 4,
      parentId: 601,
    }));
  });

  it('preserves nested hierarchy when syncing folders from attribute-based parent ids', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.find.mockResolvedValue([]);

    vi.spyOn(sourceCatalog, 'getAllFolders').mockResolvedValue([
      { id: 'root', type: 'folders', attributes: { name: 'Root', parent_id: null } },
      { id: 'child', type: 'folders', attributes: { name: 'Child', parent_id: 'root' } },
      { id: 'leaf', type: 'folders', attributes: { name: 'Leaf', parent_id: 'child' } },
    ]);

    let nextFolderId = 500;
    foldersService.create.mockImplementation(async (projectId: number, dto: any) => ({
      id: nextFolderId++,
      projectId,
      ...dto,
    }));

    const result = await service.syncFolderStructure(10, {
      cucumberProjectId: 'proj-1',
      testSuiteId: 4,
    } as any);

    expect(result.foldersCreated).toBe(3);
    expect(foldersService.create).toHaveBeenNthCalledWith(1, 10, expect.objectContaining({
      name: 'Root',
      testSuiteId: 4,
      parentId: undefined,
    }));
    expect(foldersService.create).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({
      name: 'Child',
      testSuiteId: 4,
      parentId: 500,
    }));
    expect(foldersService.create).toHaveBeenNthCalledWith(3, 10, expect.objectContaining({
      name: 'Leaf',
      testSuiteId: 4,
      parentId: 501,
    }));
  });

  it('preserves nested hierarchy when syncing folders from cucumber parent-id attributes', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.find.mockResolvedValue([]);

    vi.spyOn(sourceCatalog, 'getAllFolders').mockResolvedValue([
      { id: '1', type: 'folders', attributes: { name: 'Root', 'parent-id': null } },
      { id: '2', type: 'folders', attributes: { name: 'Child', 'parent-id': 1 } },
      { id: '3', type: 'folders', attributes: { name: 'Leaf', 'parent-id': 2 } },
    ]);

    let nextFolderId = 600;
    foldersService.create.mockImplementation(async (projectId: number, dto: any) => ({
      id: nextFolderId++,
      projectId,
      ...dto,
    }));

    const result = await service.syncFolderStructure(10, {
      cucumberProjectId: 'proj-1',
      testSuiteId: 4,
    } as any);

    expect(result.foldersCreated).toBe(3);
    expect(foldersService.create).toHaveBeenNthCalledWith(1, 10, expect.objectContaining({
      name: 'Root',
      testSuiteId: 4,
      parentId: undefined,
    }));
    expect(foldersService.create).toHaveBeenNthCalledWith(2, 10, expect.objectContaining({
      name: 'Child',
      testSuiteId: 4,
      parentId: 600,
    }));
    expect(foldersService.create).toHaveBeenNthCalledWith(3, 10, expect.objectContaining({
      name: 'Leaf',
      testSuiteId: 4,
      parentId: 601,
    }));
  });

  it('skips scenarios that are already imported', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.find.mockResolvedValue([]);
    folderRepo.save.mockImplementation((f) => Promise.resolve({ ...f, id: f.id ?? 400 }));

    const metaRepo = (service as any).metaRepo;
    metaRepo.createQueryBuilder.mockImplementation(() => ({
      innerJoin: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      getRawMany: vi.fn().mockResolvedValue([
        { scenarioId: 'scn-already', testCaseId: 999 },
      ]),
    }));

    const result = await service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'selected-scenarios',
      testSuiteId: 4,
      scenarios: [
        { id: 'scn-already', name: 'Already Imported', description: '', folderId: 'f1', folderName: 'Folder', content: 'Given...', priority: null, tags: [] },
        { id: 'scn-new', name: 'New Scenario', description: '', folderId: 'f1', folderName: 'Folder', content: 'When...', priority: null, tags: [] },
      ],
      scenarioFolderPaths: {
        'scn-already': ['Folder'],
        'scn-new': ['Folder'],
      },
    } as any, actor);

    expect(result.skipped).toBe(1);
    expect(result.testCasesImported).toBe(1);
    expect(testCasesService.create).toHaveBeenCalledTimes(1);
  });

  it('deduplicates duplicate cucumber tag keys before creating metadata', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.find.mockResolvedValue([]);
    folderRepo.save.mockImplementation((f) => Promise.resolve({ ...f, id: f.id ?? 401 }));

    await service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'selected-scenarios',
      testSuiteId: 4,
      scenarios: [
        scenario('scn-dup-tags', {
          tags: [
            { id: 'tag-1', key: 'priority', value: 'high' },
            { id: 'tag-2', key: 'priority', value: 'low' },
            { id: 'tag-3', key: 'component', value: 'checkout' },
            { id: 'tag-4', key: 'component', value: 'payments' },
          ],
        }),
      ],
      scenarioFolderPaths: {
        'scn-dup-tags': ['Folder'],
      },
    } as any, actor);

    expect(testCasesService.create).toHaveBeenCalledTimes(1);
    expect(testCasesService.create).toHaveBeenCalledWith(
      expect.any(Number),
      expect.objectContaining({
        metadata: [
          { key: 'cucumberStudioId', value: 'scn-dup-tags' },
          { key: 'cucumberStudioProjectId', value: 'proj-1' },
          { key: 'cucumberStudioFolder', value: 'Folder' },
          { key: 'cucumber_tag_priority', value: 'high' },
          { key: 'cucumber_tag_component', value: 'checkout' },
        ],
      }),
      actor,
    );
  });

  it('creates test cases in project root when leafFolder is null', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });
    folderRepo.findOne.mockResolvedValue(null);
    folderRepo.find.mockResolvedValue([]);
    folderRepo.save.mockImplementation((f) => Promise.resolve({ ...f, id: 300 }));

    await service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'selected-scenarios',
      testSuiteId: 4,
      scenarios: [scenario('scn-2')],
      scenarioFolderPaths: {},
    } as any, actor);

    expect(testCasesService.createInProjectRoot).toHaveBeenCalledWith(
      10,
      expect.objectContaining({
        title: 'Scenario scn-2',
        content: 'Scenario: Test',
        status: 'draft',
        priority: 'medium',
        automationTestCoverage: 'manual',
        metadata: expect.arrayContaining([
          expect.objectContaining({ key: 'cucumberStudioId', value: 'scn-2' }),
          expect.objectContaining({ key: 'cucumberStudioProjectId', value: 'proj-1' }),
        ]),
      }),
      actor,
    );
    expect(testCasesService.create).not.toHaveBeenCalled();
  });
});
