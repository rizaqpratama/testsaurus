import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Role } from '../src/identity/domain/role.entity';
import { SeedRolesService } from '../src/identity/domain/seed-roles.service';
import { CreateRoleUseCase } from '../src/identity/features/create-role/create-role.use-case';
import { DeleteRoleUseCase } from '../src/identity/features/delete-role/delete-role.use-case';
import { GetRoleUseCase } from '../src/identity/features/get-role/get-role.use-case';
import { GetRolesByIdsUseCase } from '../src/identity/features/get-roles-by-ids/get-roles-by-ids.use-case';
import { ListRolesUseCase } from '../src/identity/features/list-roles/list-roles.use-case';
import { UpdateRoleUseCase } from '../src/identity/features/update-role/update-role.use-case';
import { Scope } from '../src/identity/public/scopes';

const fixedDate = new Date('2026-04-14T10:46:04.332Z');

const mockRole = (overrides: Partial<Role> = {}): Role =>
  ({ id: 1, name: 'Member', description: 'Desc', scopes: [Scope.READ_TEST_CASES], isSystem: false, createdAt: fixedDate, updatedAt: fixedDate, ...overrides } as Role);

describe('Identity role slices', () => {
  let service: any;
  let repo: { find: vi.Mock; findOne: vi.Mock; save: vi.Mock; remove: vi.Mock; create: vi.Mock; findByIds: vi.Mock };

  beforeEach(async () => {
    repo = {
      find: vi.fn(),
      findOne: vi.fn(),
      save: vi.fn(),
      remove: vi.fn(),
      create: vi.fn((d) => d),
      findByIds: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SeedRolesService, ListRolesUseCase, GetRoleUseCase, GetRolesByIdsUseCase, CreateRoleUseCase, UpdateRoleUseCase, DeleteRoleUseCase,
        { provide: getRepositoryToken(Role), useValue: repo },
      ],
    }).compile();

    service = {
    onModuleInit: () => module.get(SeedRolesService).onModuleInit(),
    findAll: () => module.get(ListRolesUseCase).execute({}),
    findOne: (id: number) => module.get(GetRoleUseCase).execute({ id }),
    findByIds: (ids: number[]) => module.get(GetRolesByIdsUseCase).execute({ ids }),
    create: (dto: any) => module.get(CreateRoleUseCase).execute({ dto }),
    update: (id: number, dto: any) => module.get(UpdateRoleUseCase).execute({ id, dto }),
    remove: (id: number) => module.get(DeleteRoleUseCase).execute({ id }),
    };
  });

  describe('findAll()', () => {
    it('returns all roles ordered by createdAt ASC', async () => {
      repo.find.mockResolvedValue([mockRole({ id: 1 }), mockRole({ id: 2 })]);

      const result = await service.findAll();

      expect(repo.find).toHaveBeenCalledWith({ order: { createdAt: 'ASC' } });
      expect(result).toHaveLength(2);
    });
  });

  describe('findOne()', () => {
    it('returns role when found', async () => {
      repo.findOne.mockResolvedValue(mockRole());

      const result = await service.findOne(1);

      expect(result).toEqual(mockRole());
    });

    it('throws NotFoundException when not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('findByIds()', () => {
    it('returns empty array when ids is empty', async () => {
      const result = await service.findByIds([]);

      expect(result).toEqual([]);
      expect(repo.findByIds).not.toHaveBeenCalled();
    });

    it('delegates to findByIds when ids non-empty', async () => {
      repo.findByIds.mockResolvedValue([mockRole({ id: 1 })]);

      const result = await service.findByIds([1]);

      expect(repo.findByIds).toHaveBeenCalledWith([1]);
    });
  });

  describe('create()', () => {
    it('creates non-system role', async () => {
      repo.findOne.mockResolvedValue(null);
      repo.save.mockImplementation((r) => Promise.resolve(r));

      const result = await service.create({ name: 'Custom', scopes: [Scope.READ_TEST_CASES] } as any);

      expect((repo.save.mock.calls[0][0] as any).isSystem).toBe(false);
    });

    it('throws ConflictException on duplicate name', async () => {
      repo.findOne.mockResolvedValue(mockRole({ name: 'Duplicate' }));

      await expect(service.create({ name: 'Duplicate', scopes: [] } as any)).rejects.toThrow(ConflictException);
    });
  });

  describe('update()', () => {
    it('throws BadRequestException when editing a system role', async () => {
      repo.findOne.mockResolvedValue(mockRole({ isSystem: true }));

      await expect(service.update(1, { name: 'New Name' } as any)).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException on duplicate name during update', async () => {
      repo.findOne
        .mockResolvedValueOnce(mockRole({ id: 1, name: 'Original' }))
        .mockResolvedValueOnce(mockRole({ id: 99, name: 'Duplicate' }));

      await expect(service.update(1, { name: 'Duplicate' } as any)).rejects.toThrow(ConflictException);
    });

    it('updates and saves when valid', async () => {
      repo.findOne
        .mockResolvedValueOnce(mockRole({ isSystem: false }))
        .mockResolvedValueOnce(null); // no name conflict
      repo.save.mockImplementation((r) => Promise.resolve(r));

      await service.update(1, { name: 'New Name' } as any);

      expect(repo.save).toHaveBeenCalled();
    });
  });

  describe('remove()', () => {
    it('throws BadRequestException when deleting a system role', async () => {
      repo.findOne.mockResolvedValue(mockRole({ isSystem: true }));

      await expect(service.remove(1)).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException when role has members (PostgreSQL 23503)', async () => {
      repo.findOne.mockResolvedValue(mockRole({ isSystem: false }));
      repo.remove.mockRejectedValue({ code: '23503' });

      await expect(service.remove(1)).rejects.toThrow(ConflictException);
    });

    it('removes role when no members', async () => {
      repo.findOne.mockResolvedValue(mockRole({ isSystem: false }));
      repo.remove.mockResolvedValue(undefined);

      await service.remove(1);

      expect(repo.remove).toHaveBeenCalledWith(mockRole({ isSystem: false }));
    });
  });

  describe('onModuleInit()', () => {
    it('seeds content roles and a separate Dashboard Admin role if not present', async () => {
      repo.findOne.mockResolvedValue(null);
      repo.save.mockResolvedValue({});

      await service.onModuleInit();

      // Dashboard management is provisioned explicitly, separate from content access.
      expect(repo.save).toHaveBeenCalledTimes(3);
      expect(repo.save.mock.calls.find(([r]) => r.name === 'Member')?.[0].scopes).not.toContain(Scope.MANAGE_PROJECT_DASHBOARDS);
      expect(repo.save.mock.calls.find(([r]) => r.name === 'Dashboard Admin')?.[0].scopes).toEqual([Scope.MANAGE_PROJECT_DASHBOARDS]);
    });

    it('skips seed when role already exists', async () => {
      repo.findOne.mockResolvedValue(mockRole()); // Member already exists

      await service.onModuleInit();

      expect(repo.save).not.toHaveBeenCalled();
    });
  });
});
