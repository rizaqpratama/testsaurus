import { ProjectOwnershipRegistry } from '../identity/public/project-ownership.registry';
import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { GenerationProfilesController } from '../../src/generation-profiles/generation-profiles.controller';
import { GenerationProfilesService } from '../../src/generation-profiles/generation-profiles.service';
import { CreateGenerationProfileDto, UpdateGenerationProfileDto } from '../../src/generation-profiles/dto/create-generation-profile.dto';
import { IdentityFacade } from '../identity/public/identity.facade';

describe('GenerationProfilesController', () => {
  let controller: GenerationProfilesController;
  let service: GenerationProfilesService;

  const mockService = {
    findByProject: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GenerationProfilesController],
      providers: [ProjectOwnershipRegistry,
        {
          provide: GenerationProfilesService,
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

    controller = module.get<GenerationProfilesController>(GenerationProfilesController);
    service = module.get<GenerationProfilesService>(GenerationProfilesService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('findByProject', () => {
    it('should delegate to service.findByProject', async () => {
      const profiles = [{ id: 1, name: 'Strict BDD' }];
      mockService.findByProject.mockResolvedValue(profiles);

      const result = await controller.findByProject(10);

      expect(result).toBe(profiles);
      expect(service.findByProject).toHaveBeenCalledWith(10);
    });
  });

  describe('create', () => {
    it('should delegate to service.create', async () => {
      const dto: CreateGenerationProfileDto = {
        name: 'Strict BDD',
        description: 'Guidance',
        content: 'Use Given/When/Then.',
      };
      const created = { id: 1, projectId: 10, ...dto };
      mockService.create.mockResolvedValue(created);

      const result = await controller.create(10, dto);

      expect(result).toBe(created);
      expect(service.create).toHaveBeenCalledWith(10, dto);
    });
  });

  describe('findOne', () => {
    it('should delegate to service.findOne', async () => {
      const profile = { id: 1, name: 'Strict BDD' };
      mockService.findOne.mockResolvedValue(profile);

      const result = await controller.findOne(1);

      expect(result).toBe(profile);
      expect(service.findOne).toHaveBeenCalledWith(1);
    });
  });

  describe('update', () => {
    it('should delegate to service.update', async () => {
      const dto: UpdateGenerationProfileDto = { description: 'Updated' };
      const updated = { id: 1, description: 'Updated' };
      mockService.update.mockResolvedValue(updated);

      const result = await controller.update(1, dto);

      expect(result).toBe(updated);
      expect(service.update).toHaveBeenCalledWith(1, dto);
    });
  });

  describe('remove', () => {
    it('should delegate to service.remove', async () => {
      mockService.remove.mockResolvedValue(undefined);

      await controller.remove(1);

      expect(service.remove).toHaveBeenCalledWith(1);
    });
  });
});
