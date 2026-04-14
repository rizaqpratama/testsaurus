import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { UsersService } from './users.service';
import { User } from './user.entity';
import { ProjectMember } from './project-member.entity';
import { Role } from '../roles/role.entity';

const mockUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 1,
    email: 't@t.com',
    name: 'Test',
    auth0Sub: 'auth0|123',
    isSuperAdmin: false,
    picture: null,
    jiraToken: null,
    jiraBaseUrl: null,
    confluenceToken: null,
    confluenceBaseUrl: null,
    confluenceEmail: null,
    cucumberAccessToken: null,
    cucumberClientId: null,
    cucumberUid: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    projectMembers: [],
    ...overrides,
  } as User);

const mockMember = (overrides: Partial<ProjectMember> = {}): ProjectMember =>
  ({ id: 1, projectId: 10, userId: 5, roles: [], createdAt: new Date(), ...overrides } as any);

const mockRole = (id: number, name: string, scopes: string[] = []): Role =>
  ({ id, name, description: '', scopes, isSystem: false, createdAt: new Date(), updatedAt: new Date() } as any);

describe('UsersService', () => {
  let service: UsersService;
  let userRepo: any;
  let memberRepo: any;
  let dataSource: any;
  let cache: { get: jest.Mock; set: jest.Mock; del: jest.Mock };

  beforeEach(async () => {
    userRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
      save: jest.fn(),
      remove: jest.fn(),
      create: jest.fn((d) => d),
      createQueryBuilder: jest.fn(() => ({
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn(),
      })),
    };
    memberRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn(),
      remove: jest.fn(),
      create: jest.fn((d) => d),
      createQueryBuilder: jest.fn(),
    };
    const roleRepo = { findByIds: jest.fn().mockResolvedValue([]) };
    dataSource = { getRepository: jest.fn() };
    cache = { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined), del: jest.fn().mockResolvedValue(undefined) };

    // Use mockImplementation to ensure every call returns the correct repo
    dataSource.getRepository
      .mockImplementation((entity: any) => {
        if (entity === User || entity === ProjectMember || entity === Role) {
          return roleRepo;
        }
        return userRepo;
      });

    const config = { get: jest.fn().mockReturnValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(ProjectMember), useValue: memberRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: CACHE_MANAGER, useValue: cache },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('syncUser()', () => {
    it('creates a new user and sets isSuperAdmin=true for the first user', async () => {
      userRepo.count.mockResolvedValue(0);
      userRepo.create.mockReturnValue(mockUser({ isSuperAdmin: true }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.syncUser({ sub: 'auth0|new', email: 'new@t.com', name: 'New User' });

      expect(result.isSuperAdmin).toBe(true);
      expect(userRepo.save).toHaveBeenCalled();
    });

    it('creates a new user with isSuperAdmin=false for subsequent users', async () => {
      userRepo.count.mockResolvedValue(1);
      userRepo.create.mockReturnValue(mockUser({ isSuperAdmin: false }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.syncUser({ sub: 'auth0|2', email: 'u@t.com', name: 'U' });

      expect(result.isSuperAdmin).toBe(false);
    });

    it('updates name, email, and picture on re-sync', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ auth0Sub: 'auth0|123', name: 'Old Name', email: 'old@t.com' }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.syncUser({ sub: 'auth0|123', email: 'new@t.com', name: 'New Name', picture: 'https://pic.url/me' });

      expect(result.name).toBe('New Name');
      expect(result.email).toBe('new@t.com');
    });

    it('invalidates user-sub cache after sync', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ auth0Sub: 'auth0|123' }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      await service.syncUser({ sub: 'auth0|123', email: 't@t.com', name: 'T' });

      expect(cache.del).toHaveBeenCalledWith('user:sub:auth0|123');
    });
  });

  describe('findByAuth0Sub()', () => {
    it('returns cached user when cache hit', async () => {
      const user = mockUser();
      cache.get.mockResolvedValueOnce(user);

      const result = await service.findByAuth0Sub('auth0|123');

      expect(result).toEqual(user);
      expect(userRepo.findOne).not.toHaveBeenCalled();
    });

    it('queries DB and caches result on cache miss', async () => {
      const user = mockUser();
      userRepo.findOne.mockResolvedValue(user);

      const result = await service.findByAuth0Sub('auth0|123');

      expect(result).toEqual(user);
      expect(cache.set).toHaveBeenCalledWith('user:sub:auth0|123', user, 300_000);
    });

    it('returns null when user not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      const result = await service.findByAuth0Sub('auth0|unknown');

      expect(result).toBeNull();
    });
  });

  describe('getUserProjectRoles()', () => {
    it('returns cached roles on cache hit', async () => {
      const roles = [mockRole(1, 'Member', ['READ_TEST_CASES'])];
      cache.get.mockResolvedValueOnce(roles);

      const result = await service.getUserProjectRoles(5, 10);

      expect(result).toEqual(roles);
      expect(memberRepo.findOne).not.toHaveBeenCalled();
    });

    it('queries DB and caches result on miss', async () => {
      const member = mockMember({ roles: [mockRole(1, 'Member', ['READ_TEST_CASES'])] });
      memberRepo.findOne.mockResolvedValue(member);

      const result = await service.getUserProjectRoles(5, 10);

      expect(result).toEqual(member.roles);
      expect(cache.set).toHaveBeenCalledWith('user:roles:5:10', member.roles, 600_000);
    });

    it('returns empty array when user has no project membership', async () => {
      memberRepo.findOne.mockResolvedValue(null);

      const result = await service.getUserProjectRoles(5, 10);

      expect(result).toEqual([]);
    });
  });

  describe('addProjectMember()', () => {
    it('throws NotFoundException when user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.addProjectMember(10, 99, [])).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when user is already a member', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ id: 5 }));
      memberRepo.findOne.mockResolvedValue(mockMember());

      await expect(service.addProjectMember(10, 5, [])).rejects.toThrow(ConflictException);
    });

    it('adds member and invalidates role and projects cache', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ id: 5 }));
      memberRepo.findOne
        .mockResolvedValueOnce(null)   // check for existing member
        .mockResolvedValueOnce(mockMember({ userId: 5, roles: [] })); // re-fetch after save
      const savedMember = mockMember({ userId: 5, roles: [] });
      memberRepo.save.mockResolvedValue(savedMember);

      await service.addProjectMember(10, 5, []);

      expect(cache.del).toHaveBeenCalledWith('user:roles:5:10');
      expect(cache.set).toHaveBeenCalledWith('projects:gen', expect.any(Number), 3_600_000);
    });
  });

  describe('updateSuperAdmin()', () => {
    it('updates isSuperAdmin flag', async () => {
      userRepo.findOne.mockResolvedValue(mockUser({ isSuperAdmin: false }));
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateSuperAdmin(5, true);

      expect(result.isSuperAdmin).toBe(true);
    });

    it('throws NotFoundException when user not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.updateSuperAdmin(999, true)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getMe()', () => {
    it('returns user profile without tokens', async () => {
      const qb = {
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({ ...mockUser(), jiraToken: 'secret', confluenceToken: 'also-secret' }),
      };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getMe(5);

      expect(result.hasJiraToken).toBe(true);
      expect((result as any).jiraToken).toBeUndefined();
    });

    it('throws NotFoundException when user not found', async () => {
      const qb = { addSelect: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(), getOne: jest.fn().mockResolvedValue(null) };
      userRepo.createQueryBuilder.mockReturnValue(qb);

      await expect(service.getMe(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateJiraSettings()', () => {
    it('stores trimmed token and URL', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateJiraSettings(5, { jiraToken: '  my-token  ', jiraBaseUrl: '  https://jira.url  ' });

      expect(result.hasJiraToken).toBe(true);
      expect(result.jiraBaseUrl).toBe('https://jira.url');
    });

    it('stores null when token is empty string', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateJiraSettings(5, { jiraToken: '' });

      expect(result.hasJiraToken).toBe(false);
    });

    it('throws NotFoundException when user not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.updateJiraSettings(999, {})).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateCucumberSettings()', () => {
    it('stores trimmed client id and uid', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateCucumberSettings(5, {
        cucumberAccessToken: ' tok  ',
        cucumberClientId: '  cid  ',
        cucumberUid: '  uid1  ',
      });

      expect(result.hasCucumberAccessToken).toBe(true);
      expect(result.hasCucumberClientId).toBe(true);
      expect(result.cucumberUid).toBe('uid1');
    });

    it('clears fields when empty string', async () => {
      userRepo.findOne.mockResolvedValue(mockUser());
      userRepo.save.mockImplementation((u) => Promise.resolve(u));

      const result = await service.updateCucumberSettings(5, {
        cucumberAccessToken: '',
        cucumberClientId: '',
        cucumberUid: '',
      });

      expect(result.hasCucumberAccessToken).toBe(false);
      expect(result.hasCucumberClientId).toBe(false);
      expect(result.cucumberUid).toBeNull();
    });

    it('throws NotFoundException when user not found', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.updateCucumberSettings(999, {})).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeProjectMember()', () => {
    it('throws NotFoundException when member not found', async () => {
      memberRepo.findOne.mockResolvedValue(null);

      await expect(service.removeProjectMember(10, 5)).rejects.toThrow(NotFoundException);
    });

    it('removes member and invalidates caches', async () => {
      memberRepo.findOne.mockResolvedValue(mockMember());
      memberRepo.remove.mockResolvedValue(undefined);

      await service.removeProjectMember(10, 5);

      expect(cache.del).toHaveBeenCalledWith('user:roles:5:10');
    });
  });
});
