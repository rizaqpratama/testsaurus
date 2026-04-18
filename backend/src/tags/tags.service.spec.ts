import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { TagsService } from './tags.service';
import { Tag } from './tag.entity';

const mockTag = (overrides: Partial<Tag> = {}): Tag =>
  ({ id: 1, name: 'Tag', projectId: 10, color: '#fff', ...overrides } as Tag);

describe('TagsService', () => {
  let service: TagsService;
  let repo: { find: jest.Mock; findOne: jest.Mock; save: jest.Mock; remove: jest.Mock; create: jest.Mock };

  beforeEach(async () => {
    repo = {
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(),
      remove: jest.fn(),
      create: jest.fn((d) => d),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TagsService,
        { provide: getRepositoryToken(Tag), useValue: repo },
      ],
    }).compile();

    service = module.get<TagsService>(TagsService);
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
