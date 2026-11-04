import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Tag } from '../src/test-management/domain/tag.entity';
import { CreateTagUseCase } from '../src/test-management/features/create-tag/create-tag.use-case';
import { DeleteTagUseCase } from '../src/test-management/features/delete-tag/delete-tag.use-case';
import { ListTagsUseCase } from '../src/test-management/features/list-tags/list-tags.use-case';
import { UpdateTagUseCase } from '../src/test-management/features/update-tag/update-tag.use-case';

const mockTag = (overrides: Partial<Tag> = {}): Tag =>
  ({ id: 1, name: 'Tag', projectId: 10, color: '#fff', ...overrides } as Tag);

describe('Catalog tag slices', () => {
  let service: any;
  let repo: { find: vi.Mock; findOne: vi.Mock; save: vi.Mock; remove: vi.Mock; create: vi.Mock };
  let cache: { get: vi.Mock; set: vi.Mock; del: vi.Mock };

  beforeEach(async () => {
    repo = {
      find: vi.fn(),
      findOne: vi.fn(),
      save: vi.fn(),
      remove: vi.fn(),
      create: vi.fn((d) => d),
    };
    cache = { get: vi.fn(), set: vi.fn().mockResolvedValue(undefined), del: vi.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListTagsUseCase, CreateTagUseCase, UpdateTagUseCase, DeleteTagUseCase,
        { provide: getRepositoryToken(Tag), useValue: repo },
        { provide: CACHE_MANAGER, useValue: cache },
      ],
    }).compile();

    service = {
      findByProject: (projectId: number) => module.get(ListTagsUseCase).execute({ projectId }),
      create: (projectId: number, dto: any) => module.get(CreateTagUseCase).execute({ projectId, dto }),
      update: (id: number, dto: any) => module.get(UpdateTagUseCase).execute({ id, dto }),
      remove: (id: number) => module.get(DeleteTagUseCase).execute({ id })
    };
  });

  describe('search cache invalidation', () => {
    it('bumps the test case generation when a tag is created', async () => {
      repo.save.mockResolvedValue(mockTag({ projectId: 10 }));

      await service.create(10, { name: 'smoke' } as any);

      expect(cache.set).toHaveBeenCalledWith('tc:gen:10', expect.any(Number), expect.any(Number));
    });

    it('bumps the generation when a tag is renamed', async () => {
      repo.findOne.mockResolvedValue(mockTag({ projectId: 10 }));
      repo.save.mockResolvedValue(mockTag({ projectId: 10, name: 'renamed' }));

      await service.update(1, { name: 'renamed' });

      expect(cache.set).toHaveBeenCalledWith('tc:gen:10', expect.any(Number), expect.any(Number));
    });

    it('bumps the generation when a tag is deleted', async () => {
      repo.findOne.mockResolvedValue(mockTag({ projectId: 10 }));

      await service.remove(1);

      expect(cache.set).toHaveBeenCalledWith('tc:gen:10', expect.any(Number), expect.any(Number));
    });
  });

  describe('findByProject()', () => {
    it('returns tags ordered by name ASC', async () => {
      repo.find.mockResolvedValue([mockTag({ name: 'Alpha' }), mockTag({ name: 'Beta' })]);

      const result = await service.findByProject(10);

      expect(repo.find).toHaveBeenCalledWith({ where: { projectId: 10 }, order: { name: 'ASC' } });
      expect(result).toHaveLength(2);
    });
  });

  describe('create()', () => {
    it('creates tag with projectId and returns it', async () => {
      repo.save.mockImplementation((t) => Promise.resolve(t));

      const result = await service.create(10, { name: 'New Tag', color: '#ff0000' } as any);

      expect(repo.create).toHaveBeenCalledWith({ name: 'New Tag', color: '#ff0000', projectId: 10 });
      expect(result).toBeDefined();
    });
  });

  describe('update()', () => {
    it('updates and returns the tag', async () => {
      repo.findOne.mockResolvedValue(mockTag({ name: 'Old' }));
      repo.save.mockImplementation((t) => Promise.resolve(t));

      const result = await service.update(1, { name: 'New Name' } as any);

      expect(result.name).toBe('New Name');
    });

    it('throws NotFoundException when tag not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.update(999, { name: 'X' } as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove()', () => {
    it('removes the tag when found', async () => {
      repo.findOne.mockResolvedValue(mockTag());
      repo.remove.mockResolvedValue(undefined);

      await service.remove(1);

      expect(repo.remove).toHaveBeenCalledWith(mockTag());
    });

    it('throws NotFoundException when tag not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.remove(999)).rejects.toThrow(NotFoundException);
    });
  });
});
