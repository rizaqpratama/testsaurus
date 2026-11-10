import { IdentityPrincipal as User } from '../src/identity/public/identity.types';
import { CountFolderTestCasesController } from '../src/test-management/features/count-folder-test-cases/count-folder-test-cases.controller';
import { CreateFolderController } from '../src/test-management/features/create-folder/create-folder.controller';
import { CreateFolderDto } from '../src/test-management/features/create-folder/create-folder.dto';
import { DeleteFolderController } from '../src/test-management/features/delete-folder/delete-folder.controller';
import { GetFolderController } from '../src/test-management/features/get-folder/get-folder.controller';
import { ListFoldersController } from '../src/test-management/features/list-folders/list-folders.controller';
import { UpdateFolderController } from '../src/test-management/features/update-folder/update-folder.controller';
import { UpdateFolderDto } from '../src/test-management/features/update-folder/update-folder.dto';

describe('Catalog folder controllers', () => {
  let controller: any;

  const mockService = {
    findTree: vi.fn(),
    findOneWithRelations: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    getTestCaseCountsByFolder: vi.fn(),
  };

  const mockUser = {
    id: 1,
    auth0Sub: 'sub|123',
  } as User;

  const mockReq = {
    user: mockUser,
  };

  beforeEach(() => {
    controller = {};
    controller.findTree = new ListFoldersController({ execute: mockService.findTree } as any);
    controller.findTree = controller.findTree.findTree.bind(controller.findTree);
    controller.getTestCaseCounts = new CountFolderTestCasesController({ execute: mockService.getTestCaseCountsByFolder } as any);
    controller.getTestCaseCounts = controller.getTestCaseCounts.getTestCaseCounts.bind(controller.getTestCaseCounts);
    controller.findOne = new GetFolderController({ execute: mockService.findOneWithRelations } as any);
    controller.findOne = controller.findOne.findOne.bind(controller.findOne);
    controller.create = new CreateFolderController({ execute: mockService.create } as any);
    controller.create = controller.create.create.bind(controller.create);
    controller.update = new UpdateFolderController({ execute: mockService.update } as any);
    controller.update = controller.update.update.bind(controller.update);
    controller.remove = new DeleteFolderController({ execute: mockService.remove } as any);
    controller.remove = controller.remove.remove.bind(controller.remove);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('findTree', () => {
    it('should call service.findTree with projectId', async () => {
      const projectId = 1;
      const expectedTree = [{ id: 1, name: 'Root', children: [] }];
      mockService.findTree.mockResolvedValue(expectedTree);

      const result = await controller.findTree(projectId);

      expect(result).toBe(expectedTree);
      expect(mockService.findTree).toHaveBeenCalledWith({ projectId, testSuiteId: undefined });
    });
  });

  describe('getTestCaseCounts', () => {
    it('should call service.getTestCaseCountsByFolder with projectId', async () => {
      const projectId = 1;
      const expectedCounts = { 1: 3, 2: 12 };
      mockService.getTestCaseCountsByFolder.mockResolvedValue(expectedCounts);

      const result = await controller.getTestCaseCounts(projectId);

      expect(result).toBe(expectedCounts);
      expect(mockService.getTestCaseCountsByFolder).toHaveBeenCalledWith({ projectId });
    });
  });

  describe('findOne', () => {
    it('should call service.findOneWithRelations with projectId and id', async () => {
      const projectId = 1;
      const id = 123;
      const expectedFolder = { id, projectId, name: 'Folder' };
      mockService.findOneWithRelations.mockResolvedValue(expectedFolder);

      const result = await controller.findOne(projectId, id);

      expect(result).toBe(expectedFolder);
      expect(mockService.findOneWithRelations).toHaveBeenCalledWith({ projectId, id });
    });
  });

  describe('create', () => {
    it('should call service.create with projectId, dto, and actor', async () => {
      const projectId = 1;
      const dto: CreateFolderDto = { name: 'New Folder', position: 1 };
      const expectedFolder = { id: 10, ...dto, projectId };
      mockService.create.mockResolvedValue(expectedFolder);

      const result = await controller.create(projectId, dto, mockReq as any);

      expect(result).toBe(expectedFolder);
      expect(mockService.create).toHaveBeenCalledWith({ projectId, dto, actor: { id: 1, sub: 'sub|123' } });
    });
  });

  describe('update', () => {
    it('should call service.update with projectId, id, dto, and actor', async () => {
      const projectId = 1;
      const id = 123;
      const dto: UpdateFolderDto = { name: 'Updated Name' };
      const expectedFolder = { id, projectId, name: 'Updated Name' };
      mockService.update.mockResolvedValue(expectedFolder);

      const result = await controller.update(projectId, id, dto, mockReq as any);

      expect(result).toBe(expectedFolder);
      expect(mockService.update).toHaveBeenCalledWith({ projectId, id, dto, actor: { id: 1, sub: 'sub|123' } });
    });
  });

  describe('remove', () => {
    it('should call service.remove with projectId, id, and actor', async () => {
      const projectId = 1;
      const id = 123;
      mockService.remove.mockResolvedValue(undefined);

      await controller.remove(projectId, id, 'TC-1', mockReq as any);

      expect(mockService.remove).toHaveBeenCalledWith({ projectId, id, actor: { id: 1, sub: 'sub|123' }, confirm: 'TC-1' });
    });
  });
});
