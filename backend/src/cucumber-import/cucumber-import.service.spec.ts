import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { CucumberImportService } from './cucumber-import.service';
import { CucumberMigrationSkip } from './cucumber-migration-skip.entity';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { Folder } from '../folders/folder.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestCasesService } from '../test-cases/test-cases.service';
import { UsersService } from '../users/users.service';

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
  find: jest.fn(),
  findOne: jest.fn(),
  save: jest.fn((f) => Promise.resolve({ ...f, id: f.id ?? Math.floor(Math.random() * 1000) + 100 })),
  create: jest.fn((d) => ({ ...d })),
});

const mockTestSuiteRepo = () => ({
  findOne: jest.fn(),
});

const mockMetaRepo = () => ({
  createQueryBuilder: jest.fn(() => ({
    innerJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
  })),
});

const mockSkipRepo = () => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn().mockResolvedValue(null),
});

const mockTestCasesService = () => ({
  create: jest.fn().mockResolvedValue({ id: 1 }),
  createEmbedded: jest.fn().mockResolvedValue({ id: 1 }),
});

const mockUsersService = () => ({
  loadUserWithCucumberCredentials: jest.fn().mockResolvedValue({
    cucumberAccessToken: null,
    cucumberClientId: null,
    cucumberUid: null,
  }),
});

const mockCache = () => ({
  get: jest.fn().mockImplementation((key: string) => {
    if (key.startsWith('cucumber:raw:')) {
      return Promise.resolve({ data: [], included: [] });
    }
    return Promise.resolve(null);
  }),
  set: jest.fn().mockResolvedValue(undefined),
  del: jest.fn().mockResolvedValue(undefined),
});

const mockConfigService = () => ({
  get: jest.fn((key: string) => {
    if (key === 'CUCUMBER_ACCESS_TOKEN') return 'token';
    if (key === 'CUCUMBER_CLIENT_ID') return 'client';
    if (key === 'CUCUMBER_UID') return 'uid';
    return null;
  }),
});

describe('CucumberImportService', () => {
  let service: CucumberImportService;
  let folderRepo: ReturnType<typeof mockFolderRepo>;
  let testSuiteRepo: ReturnType<typeof mockTestSuiteRepo>;
  let testCasesService: ReturnType<typeof mockTestCasesService>;

  beforeEach(async () => {
    folderRepo = mockFolderRepo();
    testSuiteRepo = mockTestSuiteRepo();
    const metaRepo = mockMetaRepo();
    const skipRepo = mockSkipRepo();
    testCasesService = mockTestCasesService();
    const usersService = mockUsersService();
    const cache = mockCache();
    const configService = mockConfigService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CucumberImportService,
        { provide: getRepositoryToken(Folder), useValue: folderRepo },
        { provide: getRepositoryToken(TestSuite), useValue: testSuiteRepo },
        { provide: getRepositoryToken(TestCaseMetadata), useValue: metaRepo },
        { provide: getRepositoryToken(CucumberMigrationSkip), useValue: skipRepo },
        { provide: getRepositoryToken(TestCase), useValue: {} },
        { provide: TestCasesService, useValue: testCasesService },
        { provide: UsersService, useValue: usersService },
        { provide: CACHE_MANAGER, useValue: cache },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<CucumberImportService>(CucumberImportService);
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

  it('rejects whole-folder-tree import mode', async () => {
    testSuiteRepo.findOne.mockResolvedValue({ id: 4, projectId: 10 });

    await expect(service.importScenarios(10, {
      cucumberProjectId: 'proj-1',
      importMode: 'whole-folder-tree',
      testSuiteId: 4,
      scenarios: [],
    } as any, actor)).rejects.toThrow(BadRequestException);
  });
});
