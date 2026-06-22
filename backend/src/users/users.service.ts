import {
  Injectable,
  NotFoundException,
  ConflictException,
  OnModuleInit,
  Inject,
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { User } from './user.entity';
import { ProjectMember } from './project-member.entity';
import { Role } from '../roles/role.entity';
import { Scope, ALL_SCOPES } from '../common/scopes';
import { SyncUserDto } from './dto/sync-user.dto';
import { UpdateJiraSettingsDto } from './dto/update-jira-settings.dto';
import { UpdateConfluenceSettingsDto } from './dto/update-confluence-settings.dto';
import { UpdateCucumberSettingsDto } from './dto/update-cucumber-settings.dto';
import { UpdateBambooSettingsDto } from './dto/update-bamboo-settings.dto';
import { UpdateGithubSettingsDto } from './dto/update-github-settings.dto';
import { IntegrationCredentialsCryptoService, IntegrationId } from '../common/crypto/integration-credentials-crypto.service';

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(ProjectMember)
    private readonly memberRepo: Repository<ProjectMember>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
  ) {}

  async onModuleInit() {
    await this.migratePlaintextTokens();
  }

  private static readonly TOKEN_COLUMNS: Array<{ field: keyof User; integration: IntegrationId }> = [
    { field: 'jiraToken', integration: 'jira' },
    { field: 'confluenceToken', integration: 'confluence' },
    { field: 'bambooToken', integration: 'bamboo' },
    { field: 'cucumberAccessToken', integration: 'cucumber' },
    { field: 'githubToken', integration: 'github' },
  ];

  private async migratePlaintextTokens(): Promise<void> {
    if (!this.integrationCrypto.isReady()) {
      const tokenCount = await this.userRepo
        .createQueryBuilder('u')
        .where('u.jiraToken IS NOT NULL')
        .orWhere('u.confluenceToken IS NOT NULL')
        .orWhere('u.bambooToken IS NOT NULL')
        .orWhere('u.cucumberAccessToken IS NOT NULL')
        .orWhere('u.githubToken IS NOT NULL')
        .getCount();
      if (tokenCount > 0) {
        throw new ServiceUnavailableException(
          'INTEGRATION_TOKENS_MASTER_KEY is required because integration tokens are present in the database',
        );
      }
      this.logger.warn('INTEGRATION_TOKENS_MASTER_KEY not set — no integration tokens found, booting with encryption disabled');
      return;
    }

    const users = await this.userRepo
      .createQueryBuilder('u')
      .addSelect([
        'u.jiraToken',
        'u.confluenceToken',
        'u.bambooToken',
        'u.cucumberAccessToken',
        'u.githubToken',
      ])
      .getMany();

    let migratedColumns = 0;
    let migratedUsers = 0;
    for (const user of users) {
      let dirty = false;
      for (const { field, integration } of UsersService.TOKEN_COLUMNS) {
        const value = user[field] as string | null;
        if (value && !this.integrationCrypto.isEncrypted(value)) {
          try {
            (user as any)[field] = this.integrationCrypto.encrypt(integration, value);
            dirty = true;
            migratedColumns++;
          } catch (err) {
            this.logger.error(
              `Failed to encrypt ${integration} token for user #${user.id}: ${err}`,
            );
          }
        }
      }
      if (dirty) {
        await this.userRepo.save(user);
        migratedUsers++;
      }
    }

    if (migratedColumns > 0) {
      this.logger.log(
        `Migrated ${migratedColumns} plaintext token column(s) to ciphertext across ${migratedUsers} user(s)`,
      );
    }
  }

  async syncUser(dto: SyncUserDto): Promise<User> {
    let user = await this.userRepo.findOne({ where: { auth0Sub: dto.sub } });

    if (!user) {
      const total = await this.userRepo.count();
      user = this.userRepo.create({
        auth0Sub: dto.sub,
        email: dto.email,
        name: dto.name,
        picture: dto.picture ?? null,
        isSuperAdmin: total === 0,
      });
    } else {
      user.email = dto.email;
      user.name = dto.name;
      if (dto.picture) user.picture = dto.picture;
    }

    const saved = await this.userRepo.save(user);
    await this.cache.del(`user:sub:${saved.auth0Sub}`);
    return saved;
  }

  async findByAuth0Sub(sub: string): Promise<User | null> {
    const cacheKey = `user:sub:${sub}`;
    const hit = await this.cache.get<User>(cacheKey);
    if (hit) return hit;
    const user = await this.userRepo.findOne({ where: { auth0Sub: sub } });
    if (user) await this.cache.set(cacheKey, user, 300_000);
    return user;
  }

  async findAll(): Promise<User[]> {
    return this.userRepo.find({ order: { createdAt: 'ASC' } });
  }

  async updateSuperAdmin(id: number, isSuperAdmin: boolean): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`User #${id} not found`);
    user.isSuperAdmin = isSuperAdmin;
    return this.userRepo.save(user);
  }

  async getProjectMembers(projectId: number): Promise<ProjectMember[]> {
    return this.memberRepo.find({
      where: { projectId },
      relations: ['user', 'roles'],
      order: { createdAt: 'ASC' },
    });
  }

  async addProjectMember(projectId: number, userId: number, roleIds: number[]): Promise<ProjectMember> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    const existing = await this.memberRepo.findOne({ where: { projectId, userId } });
    if (existing) throw new ConflictException('User is already a member of this project');

    const roles = await this.dataSource.getRepository(Role).findByIds(roleIds);

    const member = this.memberRepo.create({ projectId, userId, roles });
    const saved = await this.memberRepo.save(member);
    await Promise.all([
      this.cache.del(`user:roles:${userId}:${projectId}`),
      this.cache.set('projects:gen', Date.now(), 3_600_000),
    ]);
    return this.memberRepo.findOne({ where: { id: saved.id }, relations: ['user', 'roles'] });
  }

  async updateMemberRoles(projectId: number, userId: number, roleIds: number[]): Promise<ProjectMember> {
    const member = await this.memberRepo.findOne({
      where: { projectId, userId },
      relations: ['roles'],
    });
    if (!member) throw new NotFoundException('Member not found');

    member.roles = await this.dataSource.getRepository(Role).findByIds(roleIds);
    await this.memberRepo.save(member);
    await this.cache.del(`user:roles:${userId}:${projectId}`);
    return this.memberRepo.findOne({ where: { id: member.id }, relations: ['user', 'roles'] });
  }

  async removeProjectMember(projectId: number, userId: number): Promise<void> {
    const member = await this.memberRepo.findOne({ where: { projectId, userId } });
    if (!member) throw new NotFoundException('Member not found');
    await this.memberRepo.remove(member);
    await Promise.all([
      this.cache.del(`user:roles:${userId}:${projectId}`),
      this.cache.set('projects:gen', Date.now(), 3_600_000),
    ]);
  }

  async getMe(userId: number): Promise<{ id: number; email: string; name: string; hasJiraToken: boolean; jiraBaseUrl: string | null; hasConfluenceToken: boolean; hasBambooToken: boolean; confluenceBaseUrl: string | null; confluenceEmail: string | null; hasCucumberCredentials: boolean; hasGithubToken: boolean }> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.jiraToken')
      .addSelect('u.bambooToken')
      .addSelect('u.confluenceToken')
      .addSelect('u.githubToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      hasJiraToken: !!user.jiraToken,
      jiraBaseUrl: user.jiraBaseUrl ?? null,
      hasBambooToken: !!user.bambooToken,
      hasConfluenceToken: !!user.confluenceToken,
      confluenceBaseUrl: user.confluenceBaseUrl ?? null,
      confluenceEmail: user.confluenceEmail ?? null,
      hasCucumberCredentials: !!(user.cucumberAccessToken && user.cucumberClientId && user.cucumberUid),
      hasGithubToken: !!user.githubToken,
    };
  }

  async updateBambooSettings(userId: number, dto: UpdateBambooSettingsDto): Promise<{ hasBambooToken: boolean }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    if (dto.bambooToken !== undefined) {
      const trimmed = dto.bambooToken?.trim();
      user.bambooToken = trimmed ? this.integrationCrypto.encrypt('bamboo', trimmed) : null;
    }

    await this.userRepo.save(user);
    await this.cache.del(`user:sub:${user.auth0Sub}`);
    return { hasBambooToken: !!user.bambooToken };
  }

  async updateJiraSettings(userId: number, dto: UpdateJiraSettingsDto): Promise<{ hasJiraToken: boolean; jiraBaseUrl: string | null }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    if (dto.jiraToken !== undefined) {
      const trimmed = dto.jiraToken?.trim();
      user.jiraToken = trimmed ? this.integrationCrypto.encrypt('jira', trimmed) : null;
    }
    if (dto.jiraBaseUrl !== undefined) {
      user.jiraBaseUrl = dto.jiraBaseUrl?.trim() || null;
    }

    await this.userRepo.save(user);
    await this.cache.del(`user:sub:${user.auth0Sub}`);

    return { hasJiraToken: !!user.jiraToken, jiraBaseUrl: user.jiraBaseUrl };
  }

  async updateConfluenceSettings(userId: number, dto: UpdateConfluenceSettingsDto): Promise<{ hasConfluenceToken: boolean; confluenceBaseUrl: string | null; confluenceEmail: string | null }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    if (dto.confluenceToken !== undefined) {
      const trimmed = dto.confluenceToken?.trim();
      user.confluenceToken = trimmed ? this.integrationCrypto.encrypt('confluence', trimmed) : null;
    }
    if (dto.confluenceBaseUrl !== undefined) {
      user.confluenceBaseUrl = dto.confluenceBaseUrl?.trim() || null;
    }
    if (dto.confluenceEmail !== undefined) {
      user.confluenceEmail = dto.confluenceEmail?.trim() || null;
    }

    await this.userRepo.save(user);
    await this.cache.del(`user:sub:${user.auth0Sub}`);

    return { hasConfluenceToken: !!user.confluenceToken, confluenceBaseUrl: user.confluenceBaseUrl, confluenceEmail: user.confluenceEmail };
  }

  async updateCucumberSettings(userId: number, dto: UpdateCucumberSettingsDto): Promise<{ hasCucumberCredentials: boolean }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    if (dto.cucumberAccessToken !== undefined) {
      const trimmed = dto.cucumberAccessToken?.trim();
      user.cucumberAccessToken = trimmed ? this.integrationCrypto.encrypt('cucumber', trimmed) : null;
    }
    if (dto.cucumberClientId !== undefined) {
      user.cucumberClientId = dto.cucumberClientId?.trim() || null;
    }
    if (dto.cucumberUid !== undefined) {
      user.cucumberUid = dto.cucumberUid?.trim() || null;
    }

    await this.userRepo.save(user);
    await this.cache.del(`user:sub:${user.auth0Sub}`);

    return { hasCucumberCredentials: !!(user.cucumberAccessToken && user.cucumberClientId && user.cucumberUid) };
  }

  async loadUserWithCucumberCredentials(userId: number): Promise<User> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.cucumberAccessToken')
      .addSelect('u.cucumberClientId')
      .addSelect('u.cucumberUid')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    return user;
  }

  async loadUserWithJiraToken(userId: number): Promise<User> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.jiraToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    return user;
  }

  async loadUserWithConfluenceToken(userId: number): Promise<User> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.confluenceToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    return user;
  }

  async loadUserWithBambooToken(userId: number): Promise<User> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.bambooToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    return user;
  }

  async loadUserWithGithubToken(userId: number): Promise<User> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.githubToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    return user;
  }

  async updateGithubSettings(userId: number, dto: UpdateGithubSettingsDto): Promise<{ hasGithubToken: boolean }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User #${userId} not found`);

    if (dto.githubToken !== undefined) {
      const trimmed = dto.githubToken?.trim();
      user.githubToken = trimmed ? this.integrationCrypto.encrypt('github', trimmed) : null;
    }

    await this.userRepo.save(user);
    await this.cache.del(`user:sub:${user.auth0Sub}`);
    return { hasGithubToken: !!user.githubToken };
  }

  async resolveBambooCredentials(userId: number): Promise<{ baseUrl: string; token: string }> {
    const baseUrl = this.config.get<string>('BAMBOO_BASE_URL')?.trim() || '';
    if (!baseUrl) throw new BadRequestException('Bamboo is not configured by administrator.');

    const user = await this.loadUserWithBambooToken(userId);
    const token = user.bambooToken ? this.integrationCrypto.decrypt('bamboo', user.bambooToken).trim() : '';
    if (!token) throw new BadRequestException('Set Bamboo token in Settings -> Integrations.');

    return { baseUrl, token };
  }

  async resolveJiraCredentials(userId: number): Promise<{ token: string; baseUrl: string | null; userEmail: string } | null> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.jiraToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.jiraToken) return null;
    const token = this.integrationCrypto.decrypt('jira', user.jiraToken).trim();
    if (!token) return null;
    return { token, baseUrl: user.jiraBaseUrl ?? null, userEmail: user.email };
  }

  async resolveConfluenceCredentials(userId: number): Promise<{ token: string; baseUrl: string; email: string | null } | null> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.confluenceToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.confluenceToken || !user.confluenceBaseUrl) return null;
    const token = this.integrationCrypto.decrypt('confluence', user.confluenceToken).trim();
    if (!token) return null;
    return { token, baseUrl: user.confluenceBaseUrl, email: user.confluenceEmail ?? null };
  }

  async resolveCucumberCredentials(userId: number): Promise<{ accessToken: string; clientId: string; uid: string } | null> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect(['u.cucumberAccessToken', 'u.cucumberClientId', 'u.cucumberUid'])
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.cucumberAccessToken || !user.cucumberClientId || !user.cucumberUid) return null;
    const accessToken = this.integrationCrypto.decrypt('cucumber', user.cucumberAccessToken).trim();
    if (!accessToken) return null;
    return { accessToken, clientId: user.cucumberClientId, uid: user.cucumberUid };
  }

  async resolveGithubToken(userId: number): Promise<string | null> {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.githubToken')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (!user.githubToken) return null;
    return this.integrationCrypto.decrypt('github', user.githubToken).trim() || null;
  }

  async getUserProjectRoles(userId: number, projectId: number): Promise<Role[]> {
    const cacheKey = `user:roles:${userId}:${projectId}`;
    const hit = await this.cache.get<Role[]>(cacheKey);
    if (hit) return hit;
    const member = await this.memberRepo.findOne({
      where: { projectId, userId },
      relations: ['roles'],
    });
    const roles = member?.roles ?? [];
    await this.cache.set(cacheKey, roles, 600_000);
    return roles;
  }

  /**
   * Return the union of all scopes a user has across every project membership.
   * Super admins receive ALL_SCOPES.
   */
  async getUserEffectiveScopes(userId: number): Promise<Set<Scope>> {
    const user = await this.userRepo.findOne({ where: { id: userId }, select: ['id', 'isSuperAdmin'] });
    if (!user) throw new NotFoundException(`User #${userId} not found`);
    if (user.isSuperAdmin) return new Set(ALL_SCOPES);

    const members = await this.memberRepo.find({
      where: { userId },
      relations: ['roles'],
      select: ['id'],
    });
    const scopes = new Set<Scope>();
    for (const m of members) {
      for (const role of m.roles ?? []) {
        for (const s of role.scopes ?? []) {
          scopes.add(s);
        }
      }
    }
    return scopes;
  }
}
