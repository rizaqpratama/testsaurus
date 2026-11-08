import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { CreateGenerationProfileUseCase } from '../src/intelligence/features/create-generation-profile/create-generation-profile.use-case';
import { UpdateGenerationProfileUseCase } from '../src/intelligence/features/update-generation-profile/update-generation-profile.use-case';
import { DeleteGenerationProfileUseCase } from '../src/intelligence/features/delete-generation-profile/delete-generation-profile.use-case';
import { GenerationProfiles } from '../src/intelligence/domain/generation-profiles';
import { GenerationProfile } from '../src/intelligence/domain/generation-profile.entity';

describe('Generation profiles', () => {
  let profiles: GenerationProfiles;
  let createGenerationProfile: CreateGenerationProfileUseCase;
  let updateGenerationProfile: UpdateGenerationProfileUseCase;
  let deleteGenerationProfile: DeleteGenerationProfileUseCase;
  let repo: Repository<GenerationProfile>;

  const mockProfile = {
    id: 1,
    projectId: 10,
    name: 'Strict BDD',
    description: 'Keep scenarios concise',
    content: 'Write clear Given/When/Then scenarios.',
    createdAt: new Date(),
    updatedAt: new Date(),
  } as GenerationProfile;

  const mockRepo = {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GenerationProfiles,
        CreateGenerationProfileUseCase,
        UpdateGenerationProfileUseCase,
        DeleteGenerationProfileUseCase,
        {
          provide: getRepositoryToken(GenerationProfile),
          useValue: mockRepo,
        },
      ],
    }).compile();

    profiles = module.get<GenerationProfiles>(GenerationProfiles);
    createGenerationProfile = module.get(CreateGenerationProfileUseCase);
    updateGenerationProfile = module.get(UpdateGenerationProfileUseCase);
    deleteGenerationProfile = module.get(DeleteGenerationProfileUseCase);
    repo = module.get<Repository<GenerationProfile>>(getRepositoryToken(GenerationProfile));
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('findByProject', () => {
    it('should return profiles for a project ordered by name', async () => {
      mockRepo.find.mockResolvedValue([mockProfile]);

      const result = await profiles.findByProject(10);

      expect(result).toEqual([mockProfile]);
      expect(repo.find).toHaveBeenCalledWith({
        where: { projectId: 10 },
        select: ['id', 'projectId', 'name', 'description', 'createdAt', 'updatedAt'],
        order: { name: 'ASC' },
      });
    });
  });

  describe('findOne', () => {
    it('should return a profile when found', async () => {
      mockRepo.findOne.mockResolvedValue(mockProfile);

      await expect(profiles.findOne(1)).resolves.toEqual(mockProfile);
      expect(repo.findOne).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    it('should throw NotFoundException when the profile does not exist', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(profiles.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create and save a generation profile', async () => {
      const dto = {
        name: 'Regression Heavy',
        description: 'Prefer negative paths',
        content: 'Generate happy path and failure scenarios.',
      };
      const created = { projectId: 10, ...dto };
      const saved = { id: 2, ...created } as GenerationProfile;
      mockRepo.create.mockReturnValue(created);
      mockRepo.save.mockResolvedValue(saved);

      const result = await createGenerationProfile.execute({ projectId: 10, dto });

      expect(result).toEqual(saved);
      expect(repo.create).toHaveBeenCalledWith({ projectId: 10, ...dto });
      expect(repo.save).toHaveBeenCalledWith(created);
    });
  });

  describe('update', () => {
    it('should merge dto into an existing profile and save it', async () => {
      const existing = { ...mockProfile };
      const dto = { description: 'Updated guidance', content: 'Updated content' };
      const updated = { ...existing, ...dto } as GenerationProfile;
      mockRepo.findOne.mockResolvedValue(existing);
      mockRepo.save.mockResolvedValue(updated);

      const result = await updateGenerationProfile.execute({ id: 1, dto });

      expect(result).toEqual(updated);
      expect(repo.save).toHaveBeenCalledWith(updated);
    });

    it('should throw NotFoundException when updating a missing profile', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(updateGenerationProfile.execute({ id: 999, dto: { name: 'Missing' } })).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should remove an existing profile', async () => {
      mockRepo.findOne.mockResolvedValue(mockProfile);
      mockRepo.remove.mockResolvedValue(mockProfile);

      await deleteGenerationProfile.execute({ id: 1 });

      expect(repo.remove).toHaveBeenCalledWith(mockProfile);
    });

    it('should throw NotFoundException when removing a missing profile', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(deleteGenerationProfile.execute({ id: 999 })).rejects.toThrow(NotFoundException);
    });
  });
});
