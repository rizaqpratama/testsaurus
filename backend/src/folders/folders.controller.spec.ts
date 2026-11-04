import { ProjectOwnershipRegistry } from '../identity/public/project-ownership.registry';
import { Test, TestingModule } from '@nestjs/testing';
import { FoldersController } from '../../src/folders/folders.controller';
import { FoldersService } from '../../src/folders/folders.service';
import { CreateFolderDto } from '../../src/folders/dto/create-folder.dto';
import { UpdateFolderDto } from '../../src/folders/dto/update-folder.dto';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { DataSource } from 'typeorm';
import { IdentityFacade } from '../identity/public/identity.facade';
import { Reflector } from '@nestjs/core';

describe('FoldersController', () => {
  let controller: FoldersController;
  let service: FoldersService;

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

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FoldersController],
      providers: [ProjectOwnershipRegistry,
        {
          provide: FoldersService,
          useValue: mockService,
        },
        {
          provide: DataSource,
          useValue: { getRepository: vi.fn() },
        },
        {
          provide: IdentityFacade,
          useValue: { getUserProjectRoles: vi.fn() },
        },
        Reflector,
      ],
    }).compile();

    controller = module.get<FoldersController>(FoldersController);
    service = module.get<FoldersService>(FoldersService);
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
      expect(mockService.findTree).toHaveBeenCalledWith(projectId, undefined);
    });
  });

  describe('getTestCaseCounts', () => {
    it('should call service.getTestCaseCountsByFolder with projectId', async () => {
      const projectId = 1;
      const expectedCounts = { 1: 3, 2: 12 };
      mockService.getTestCaseCountsByFolder.mockResolvedValue(expectedCounts);

      const result = await controller.getTestCaseCounts(projectId);

      expect(result).toBe(expectedCounts);
      expect(mockService.getTestCaseCountsByFolder).toHaveBeenCalledWith(projectId);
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
      expect(mockService.findOneWithRelations).toHaveBeenCalledWith(projectId, id);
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
      expect(mockService.create).toHaveBeenCalledWith(projectId, dto, { id: 1, sub: 'sub|123' });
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
      expect(mockService.update).toHaveBeenCalledWith(projectId, id, dto, { id: 1, sub: 'sub|123' });
    });
  });

  describe('remove', () => {
    it('should call service.remove with projectId, id, and actor', async () => {
      const projectId = 1;
      const id = 123;
      mockService.remove.mockResolvedValue(undefined);

      await controller.remove(projectId, id, mockReq as any);

      expect(mockService.remove).toHaveBeenCalledWith(projectId, id, { id: 1, sub: 'sub|123' });
    });
  });
});
