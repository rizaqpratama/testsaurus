import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { PromptTemplatesService } from './prompt-templates.service';
import { PromptVersion } from './prompt-version.entity';
import { PromptBlock } from './prompt-block.entity';
import { BASE_SKILL, PROMPT_SKILLS, PROMPT_VERSION } from '../ai-chat/prompt-skills';
import { WorkflowDefinitionEntity } from '../workflows/entities/workflow-definition.entity';
import { WorkflowNodePromptBindingEntity } from '../workflows/entities/workflow-node-prompt-binding.entity';

const makeVersion = (overrides: Partial<PromptVersion> = {}): PromptVersion =>
  ({ id: 1, label: PROMPT_VERSION, isActive: true, blocks: [], createdAt: new Date(), updatedAt: new Date(), ...overrides } as PromptVersion);

const makeBlock = (overrides: Partial<PromptBlock> = {}): PromptBlock =>
  ({ id: 1, versionId: 1, key: 'base', content: BASE_SKILL, position: 0, version: undefined as any, ...overrides } as PromptBlock);

describe('PromptTemplatesService', () => {
  let service: PromptTemplatesService;

  const versionRepo = {
    count: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
    remove: vi.fn(),
    update: vi.fn(),
  };

  const blockRepo = {
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
  };

  const dataSource = {
    transaction: vi.fn(),
  };
  const workflowDefinitionRepo = {
    find: vi.fn(),
  };
  const bindingRepo = {
    find: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PromptTemplatesService,
        { provide: getRepositoryToken(PromptVersion), useValue: versionRepo },
        { provide: getRepositoryToken(PromptBlock), useValue: blockRepo },
        { provide: getRepositoryToken(WorkflowDefinitionEntity), useValue: workflowDefinitionRepo },
        { provide: getRepositoryToken(WorkflowNodePromptBindingEntity), useValue: bindingRepo },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get<PromptTemplatesService>(PromptTemplatesService);
  });

  describe('seedFromDefaults', () => {
    it('skips seeding when versions already exist', async () => {
      versionRepo.count.mockResolvedValue(1);
      await service.seedFromDefaults();
      expect(versionRepo.create).not.toHaveBeenCalled();
    });

    it('seeds a version with all prompt blocks when empty', async () => {
      versionRepo.count.mockResolvedValue(0);
      const created = makeVersion({ id: 42 });
      versionRepo.create.mockReturnValue(created);
      versionRepo.save.mockResolvedValue(created);
      blockRepo.create.mockImplementation((d) => d);
      blockRepo.save.mockResolvedValue([]);

      await service.seedFromDefaults();

      expect(versionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ label: PROMPT_VERSION, isActive: true }));
      const expectedKeys = ['base', ...Object.keys(PROMPT_SKILLS)];
      expect(blockRepo.create).toHaveBeenCalledTimes(expectedKeys.length);
      expect(blockRepo.save).toHaveBeenCalled();
    });
  });

  describe('getActiveBlocks', () => {
    it('returns null when no active version exists', async () => {
      versionRepo.findOne.mockResolvedValue(null);
      const result = await service.getActiveBlocks();
      expect(result).toBeNull();
    });

    it('returns a key→content map from the active version blocks', async () => {
      const version = makeVersion({
        blocks: [
          makeBlock({ key: 'base', content: 'BASE' }),
          makeBlock({ id: 2, key: 'core', content: 'CORE' }),
        ],
      });
      versionRepo.findOne.mockResolvedValue(version);

      const result = await service.getActiveBlocks();
      expect(result).toEqual({ base: 'BASE', core: 'CORE' });
    });

    it('returns cached value within TTL', async () => {
      const version = makeVersion({ blocks: [makeBlock({ key: 'base', content: 'CACHED' })] });
      versionRepo.findOne.mockResolvedValue(version);

      await service.getActiveBlocks();
      await service.getActiveBlocks();

      expect(versionRepo.findOne).toHaveBeenCalledTimes(1);
    });

    it('returns null on DB error (fallback trigger)', async () => {
      versionRepo.findOne.mockRejectedValue(new Error('DB down'));
      const result = await service.getActiveBlocks();
      expect(result).toBeNull();
    });

    it('re-fetches after invalidateCache()', async () => {
      const version = makeVersion({ blocks: [makeBlock()] });
      versionRepo.findOne.mockResolvedValue(version);

      await service.getActiveBlocks();
      service.invalidateCache();
      await service.getActiveBlocks();

      expect(versionRepo.findOne).toHaveBeenCalledTimes(2);
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when not found', async () => {
      versionRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne(99)).rejects.toThrow(NotFoundException);
    });

    it('returns version with sorted blocks', async () => {
      const version = makeVersion({
        blocks: [makeBlock({ position: 2 }), makeBlock({ id: 2, position: 0 })],
      });
      versionRepo.findOne.mockResolvedValue(version);
      const result = await service.findOne(1);
      expect(result.blocks[0].position).toBe(0);
      expect(result.blocks[1].position).toBe(2);
    });
  });

  describe('cloneVersion', () => {
    it('creates a new inactive version with copied blocks', async () => {
      const source = makeVersion({
        blocks: [makeBlock({ key: 'base', content: 'B', position: 0 })],
      });
      versionRepo.findOne.mockResolvedValueOnce(source);
      const newVersion = makeVersion({ id: 2, label: 'copy', isActive: false });
      versionRepo.create.mockReturnValue(newVersion);
      versionRepo.save.mockResolvedValue(newVersion);
      blockRepo.create.mockImplementation((d) => d);
      blockRepo.save.mockResolvedValue([]);
      versionRepo.findOne.mockResolvedValueOnce({ ...newVersion, blocks: [] });

      await service.cloneVersion(1, 'copy');

      expect(versionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ label: 'copy', isActive: false }));
      expect(blockRepo.create).toHaveBeenCalledWith(expect.objectContaining({ key: 'base', content: 'B' }));
    });
  });

  describe('activateVersion', () => {
    it('deactivates all versions and activates the target', async () => {
      const version = makeVersion({ id: 5 });
      versionRepo.findOne.mockResolvedValue(version);
      dataSource.transaction.mockImplementation(async (fn) => {
        const execute = vi.fn().mockResolvedValue(undefined);
        const set = vi.fn().mockReturnValue({ execute });
        const updateQb = vi.fn().mockReturnValue({ set });
        const createQueryBuilder = vi.fn().mockReturnValue({ update: updateQb });
        const update = vi.fn().mockResolvedValue(undefined);
        const em = { createQueryBuilder, update };
        await fn(em);
        expect(createQueryBuilder).toHaveBeenCalledTimes(1);
        expect(updateQb).toHaveBeenCalledWith(PromptVersion);
        expect(set).toHaveBeenCalledWith({ isActive: false });
        expect(execute).toHaveBeenCalledTimes(1);
        expect(update).toHaveBeenCalledWith(PromptVersion, { id: 5 }, { isActive: true });
      });

      await service.activateVersion(5);

      expect(dataSource.transaction).toHaveBeenCalled();
    });

    it('invalidates cache after activation', async () => {
      const version = makeVersion({ blocks: [makeBlock()] });
      versionRepo.findOne.mockResolvedValue(version);
      dataSource.transaction.mockImplementation(async (fn) =>
        fn({
          createQueryBuilder: () => ({
            update: () => ({
              set: () => ({ execute: vi.fn().mockResolvedValue(undefined) }),
            }),
          }),
          update: vi.fn().mockResolvedValue(undefined),
        }),
      );

      await service.getActiveBlocks();
      await service.activateVersion(1);
      versionRepo.findOne.mockResolvedValue(version);
      await service.getActiveBlocks();

      expect(versionRepo.findOne).toHaveBeenCalledTimes(3);
    });
  });

  describe('updateBlock', () => {
    it('throws NotFoundException when block not found', async () => {
      blockRepo.findOne.mockResolvedValue(null);
      await expect(service.updateBlock(1, 99, { content: 'x' })).rejects.toThrow(NotFoundException);
    });

    it('updates content and invalidates cache when version is active', async () => {
      const block = makeBlock();
      blockRepo.findOne.mockResolvedValue(block);
      blockRepo.save.mockResolvedValue({ ...block, content: 'new' });
      versionRepo.findOne.mockResolvedValue(makeVersion({ isActive: true }));

      service['cache'] = { blocks: { base: 'old' }, expiresAt: Date.now() + 60000 };
      await service.updateBlock(1, 1, { content: 'new' });

      expect(service['cache']).toBeNull();
    });

    it('does not invalidate cache when version is not active', async () => {
      const block = makeBlock();
      blockRepo.findOne.mockResolvedValue(block);
      blockRepo.save.mockResolvedValue(block);
      versionRepo.findOne.mockResolvedValue(makeVersion({ isActive: false }));

      service['cache'] = { blocks: { base: 'old' }, expiresAt: Date.now() + 60000 };
      await service.updateBlock(1, 1, { content: 'new' });

      expect(service['cache']).not.toBeNull();
    });
  });

  describe('deleteVersion', () => {
    it('throws BadRequestException when trying to delete the active version', async () => {
      versionRepo.findOne.mockResolvedValue(makeVersion({ isActive: true }));
      await expect(service.deleteVersion(1)).rejects.toThrow(BadRequestException);
    });

    it('removes inactive version', async () => {
      const version = makeVersion({ isActive: false });
      versionRepo.findOne.mockResolvedValue(version);
      versionRepo.remove.mockResolvedValue(version);

      await service.deleteVersion(1);
      expect(versionRepo.remove).toHaveBeenCalledWith(version);
    });
  });
});
