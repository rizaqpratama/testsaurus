import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from './api-key.entity';

@Injectable()
export class ApiKeyUsageTracker implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ApiKeyUsageTracker.name);
  private usageCache = new Map<number, { lastUsedAt: Date; dirtyAt: number }>();
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private readonly FLUSH_INTERVAL_MS = 30_000;
  constructor(@InjectRepository(ApiKey) private readonly apiKeyRepo: Repository<ApiKey>) {}
  onModuleInit() {
    this.flushTimer = setInterval(() => this.flushDirtyKeys(), this.FLUSH_INTERVAL_MS);
  }
  onModuleDestroy() {
    if (this.flushTimer) clearInterval(this.flushTimer);
    // Flush any remaining dirty entries on shutdown
    this.flushDirtyKeys();
  }
  forget(id: number): void { this.usageCache.delete(id); }
  markUsed(keyId: number) {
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
}
