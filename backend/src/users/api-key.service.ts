import {
  Injectable,
  NotFoundException,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { ApiKey } from './api-key.entity';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { ApiKeyResponseDto } from './dto/api-key-response.dto';
import { Scope } from '../common/scopes';

const KEY_PREFIX = 'tstsk_live_';
const DEFAULT_SCOPES: Scope[] = [Scope.WRITE_TEST_CASES, Scope.READ_TEST_RUNS];

@Injectable()
export class ApiKeyService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ApiKeyService.name);

  /**
   * In-memory write-behind cache for lastUsedAt updates.
   * Maps keyId → { lastUsedAt, dirtyAt (ms timestamp) }
   */
  private usageCache = new Map<number, { lastUsedAt: Date; dirtyAt: number }>();
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private readonly FLUSH_INTERVAL_MS = 30_000;

  constructor(
    @InjectRepository(ApiKey)
    private readonly apiKeyRepo: Repository<ApiKey>,
  ) {}

  onModuleInit() {
    this.flushTimer = setInterval(() => this.flushDirtyKeys(), this.FLUSH_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.flushTimer) clearInterval(this.flushTimer);
    // Flush any remaining dirty entries on shutdown
    this.flushDirtyKeys();
  }

  /**
   * Generate a new API key for a user.
   * Returns the plain-text key ONCE — it cannot be retrieved again.
   */
  async generate(
    userId: number,
    dto: CreateApiKeyDto,
  ): Promise<{ plainKey: string; key: ApiKeyResponseDto }> {
    const rawKey = `${KEY_PREFIX}${randomBytes(16).toString('hex')}`;
    const keyHash = await this.hash(rawKey);
    const keyPrefix = rawKey.substring(0, 16);
    const scopes = dto.scopes?.length ? dto.scopes : DEFAULT_SCOPES;
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 86_400_000)
      : null;
    const projectIds =
      dto.projectIds !== undefined ? dto.projectIds : null;

    const saved = await this.apiKeyRepo.save(
      this.apiKeyRepo.create({
        keyHash,
        keyPrefix,
        name: dto.name,
        userId,
        scopes,
        projectIds,
        expiresAt,
      }),
    );

    return { plainKey: rawKey, key: this.toResponseDto(saved) };
  }

  /**
   * Validate a plain-text API key.
   * Returns the ApiKey entity with its associated user if valid, null otherwise.
   * Updates lastUsedAt in-memory (flushed to DB every 30s).
   */
  async validate(rawKey: string): Promise<ApiKey | null> {
    if (!rawKey?.startsWith(KEY_PREFIX)) return null;

    const candidatePrefix = rawKey.substring(0, 16);

    const key = await this.apiKeyRepo
      .createQueryBuilder('apiKey')
      .addSelect('apiKey.keyHash')
      .leftJoinAndSelect('apiKey.user', 'user')
      .where('apiKey.keyPrefix = :candidatePrefix', { candidatePrefix })
      .getOne();
    if (!key) return null;

    if (!key.user) {
      this.log.warn(
        `API key ${key.id} resolved without linked user (prefix=${key.keyPrefix})`,
      );
      return null;
    }

    if (!key.keyHash) {
      this.log.warn(
        `API key ${key.id} resolved without keyHash selected (prefix=${key.keyPrefix})`,
      );
      return null;
    }

    if (key.expiresAt && key.expiresAt < new Date()) return null;

    const valid = await this.compare(rawKey, key.keyHash);
    if (!valid) return null;

    this.touchLastUsed(key.id);
    return key;
  }

  /**
   * Revoke (delete) an API key. Only the owner can revoke their own keys.
   */
  async revoke(id: number, userId: number): Promise<void> {
    const key = await this.apiKeyRepo.findOne({ where: { id, userId } });
    if (!key) throw new NotFoundException('API key not found');
    await this.apiKeyRepo.remove(key);
    this.usageCache.delete(id);
  }

  /**
   * List all API keys for a user. Never includes the hash or plain key.
   */
  async listForUser(userId: number): Promise<ApiKeyResponseDto[]> {
    const keys = await this.apiKeyRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      select: [
        'id',
        'keyPrefix',
        'name',
        'scopes',
        'projectIds',
        'expiresAt',
        'lastUsedAt',
        'createdAt',
      ],
    });
    return keys.map((k) => this.toResponseDto(k));
  }

  async getById(id: number): Promise<ApiKey | null> {
    return this.apiKeyRepo.findOne({ where: { id } });
  }

  // ── In-memory lastUsedAt cache ───────────────────────────────────────────

  private touchLastUsed(keyId: number) {
    const now = new Date();
    const entry = this.usageCache.get(keyId) ?? { lastUsedAt: now, dirtyAt: 0 };
    entry.lastUsedAt = now;
    entry.dirtyAt = Date.now();
    this.usageCache.set(keyId, entry);
  }

  private async flushDirtyKeys() {
    const dirty = [...this.usageCache.entries()].filter(([, e]) => e.dirtyAt > 0);
    if (!dirty.length) return;
    try {
      await this.apiKeyRepo
        .createQueryBuilder()
        .update(ApiKey)
        .set({ lastUsedAt: new Date() })
        .whereInIds(dirty.map(([id]) => id))
        .execute();
      for (const [id] of dirty) {
        const entry = this.usageCache.get(id)!;
        entry.dirtyAt = 0;
        this.usageCache.set(id, entry);
      }
    } catch (err) {
      this.log.warn('Failed to flush lastUsedAt for API keys', err);
    }
  }

  // ── Password hashing (bcrypt) ─────────────────────────────────────────────

  private async hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, 12);
  }

  private async compare(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  // ── DTO mapping ────────────────────────────────────────────────────────────

  private toResponseDto(k: ApiKey): ApiKeyResponseDto {
    return {
      id: k.id,
      keyPrefix: k.keyPrefix,
      name: k.name,
      scopes: k.scopes,
      projectIds: k.projectIds,
      expiresAt: k.expiresAt?.toISOString() ?? null,
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
    };
  }
}
