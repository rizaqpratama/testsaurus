import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import type { ReportScenarioDetail } from '@testsaurus/shared';
import { StorageService } from '../storage/storage.service';
import { parseAllureReportZip } from './allure-report-parser';
import { sanitizeReportDetail } from './test-run-reports.service';

type GenerationJob = {
  id: string;
  sourceId: string;
  testRunId: number;
  testRunExecutionId: number;
  attemptId: string;
  attemptCount: number;
  leaseToken: string;
};

type ParsedAsset = { id: string; sourcePath: string; mimeType: string; buffer: Buffer };

const PARSER_VERSION = 1;
const MAX_RETRIES = 5;
const LEASE_MS = 120_000;
const HEARTBEAT_MS = 20_000;
const POLL_MS = 2_000;
const MAX_SOURCE_BYTES = 100 * 1024 * 1024;
const MAX_ASSET_BYTES = 32 * 1024 * 1024;
const GENERATED_IMPORT_DIAGNOSTIC = 'Imported generated Allure report: original result UUIDs, parameter display modes and fixture relationships may be unavailable.';
type MappingItem = { id: number; testCaseId: number; tcRefId: string | null; title: string };

@Injectable()
export class TestRunReportsWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TestRunReportsWorker.name);
  private readonly maxConcurrency = this.readConcurrency(process.env.TEST_RUN_REPORT_WORKER_CONCURRENCY);
  private readonly inFlight = new Set<Promise<void>>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private polling = false;
  private stopping = false;

  constructor(private readonly dataSource: DataSource, private readonly storage: StorageService) {}

  onModuleInit(): void {
    this.pollTimer = setInterval(() => void this.poll(), POLL_MS);
    this.pollTimer.unref?.();
    void this.poll();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    await Promise.allSettled([...this.inFlight]);
  }

  private async poll(): Promise<void> {
    if (this.polling || this.stopping) return;
    this.polling = true;
    try {
      await this.sweepStagedOrphans();
      while (!this.stopping && this.inFlight.size < this.maxConcurrency) {
        const job = await this.claimGeneration();
        if (!job) break;
        const work = this.processGeneration(job)
          .catch((error) => this.logger.error('Report worker task escaped its retry handler.', error instanceof Error ? error.stack : undefined))
          .finally(() => this.inFlight.delete(work));
        this.inFlight.add(work);
      }
      if (this.inFlight.size < this.maxConcurrency) await this.processOneCleanup();
    } catch (error) {
      this.logger.warn('Report worker poll failed; it will retry on the next interval.', error instanceof Error ? error.message : 'unknown');
    } finally {
      this.polling = false;
    }
  }

  private async claimGeneration(): Promise<GenerationJob | null> {
    const leaseToken = randomUUID();
    const result = await this.dataSource.query(
      `WITH candidate AS (
         SELECT id FROM test_run_report_generations
         WHERE (status = 'queued' AND "nextAttemptAt" <= now())
            OR (status = 'processing' AND "leaseExpiresAt" < now())
         ORDER BY "nextAttemptAt", "createdAt", id
         FOR UPDATE SKIP LOCKED LIMIT 1
       )
       UPDATE test_run_report_generations g
       SET status = 'processing', "attemptCount" = g."attemptCount" + 1,
           "leaseToken" = $1::uuid, "leaseExpiresAt" = now() + interval '120 seconds',
           "heartbeatAt" = now(), "lastAttemptAt" = now(), "updatedAt" = now()
       FROM candidate WHERE g.id = candidate.id
       RETURNING g.id::text AS id, g."sourceId"::text AS "sourceId", g."testRunId",
                 g."testRunExecutionId", g."attemptId"::text AS "attemptId", g."attemptCount"`,
      [leaseToken],
    );
    const rows = this.mutationRows<Omit<GenerationJob, 'leaseToken'>>(result);
    if (!rows[0]) return null;
    return { ...rows[0], leaseToken };
  }

  private async processGeneration(job: GenerationJob): Promise<void> {
    let heartbeatLost = false;
    const heartbeatTimer = setInterval(() => {
      void this.heartbeat(job).then((alive) => { if (!alive) heartbeatLost = true; })
        .catch(() => { heartbeatLost = true; });
    }, HEARTBEAT_MS);
    heartbeatTimer.unref?.();

    try {
      const inputs = await this.loadInputs(job);
      if (!inputs) {
        await this.markSuperseded(job);
        return;
      }
      if (inputs.sourceBuffer.length > MAX_SOURCE_BYTES) throw new Error('Retained source exceeded its processing bound.');

      const parsed = await parseAllureReportZip(inputs.sourceBuffer, inputs.mappingItems);
      if (heartbeatLost) return;
      if (!parsed.hasAllure) throw new Error('Retained source no longer contains Allure result records.');

      const inventoryPaths = new Set(inputs.inventory.map((entry: any) => String(entry.path)));
      const assets = this.validateAssets(parsed.assets as ParsedAsset[], inventoryPaths);
      await this.persistAssetObjects(job, assets, () => heartbeatLost);
      if (heartbeatLost) return;
      await this.publish(job, parsed.scenarios, assets, parsed.diagnostics, () => heartbeatLost);
    } catch (error) {
      if (heartbeatLost) return;
      const safeMessage = error instanceof Error ? error.message : 'unknown report generation failure';
      this.logger.warn('Native report generation failed for generation ' + job.id + ': ' + safeMessage.slice(0, 500));
      await this.retryOrFail(job);
    } finally {
      clearInterval(heartbeatTimer);
    }
  }

  private async loadInputs(job: GenerationJob): Promise<{
    sourceBuffer: Buffer;
    digest: string;
    inventory: Array<{ path: string; compressedSize: number; uncompressedSize: number }>;
    mappingItems: MappingItem[];
  } | null> {
    const rows = await this.dataSource.query(
      `SELECT src."storageKey", src.digest, src."entryInventory", src."hasAllure", src."mappingItems",
              e."reportAttemptId"::text AS "currentAttemptId", s."attemptId"::text AS "stateAttemptId",
              s."sourceId"::text AS "currentSourceId", s."pendingGenerationId"::text AS "pendingGenerationId"
       FROM test_run_report_sources src
       JOIN test_run_executions e ON e.id = src."testRunExecutionId"
       JOIN test_run_report_states s ON s."testRunExecutionId" = e.id
       WHERE src.id = $1 AND e.id = $2`,
      [job.sourceId, job.testRunExecutionId],
    ) as Array<Record<string, any>>;
    const row = rows[0];
    if (!row || !row.hasAllure || row.currentAttemptId !== job.attemptId || row.stateAttemptId !== job.attemptId ||
        row.currentSourceId !== job.sourceId || row.pendingGenerationId !== job.id) return null;
    const { body, contentLength } = await this.storage.getObjectStream(row.storageKey);
    if (contentLength < 0 || contentLength > MAX_SOURCE_BYTES) {
      body.destroy();
      throw new Error('Retained source exceeds the worker processing bound.');
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of body) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > MAX_SOURCE_BYTES) {
        body.destroy();
        throw new Error('Retained source exceeded the worker processing bound.');
      }
      chunks.push(bytes);
    }
    const sourceBuffer = Buffer.concat(chunks, size);
    const digest = createHash('sha256').update(sourceBuffer).digest('hex');
    if (digest !== row.digest) throw new Error('Retained source digest verification failed.');
    return {
      sourceBuffer,
      digest,
      inventory: row.entryInventory ?? [],
      mappingItems: Array.isArray(row.mappingItems) ? row.mappingItems : [],
    };
  }

  private validateAssets(assets: ParsedAsset[], inventory: Set<string>): ParsedAsset[] {
    if (!Array.isArray(assets) || assets.length > 10_000) throw new Error('Parser produced an invalid attachment inventory.');
    const ids = new Set<string>();
    return assets.map((asset) => {
      if (!asset || typeof asset.id !== 'string' || !asset.id || asset.id.length > 256 ||
          typeof asset.sourcePath !== 'string' || !Buffer.isBuffer(asset.buffer) || asset.buffer.length > MAX_ASSET_BYTES) {
        throw new Error('Parser produced an invalid or oversized attachment.');
      }
      const sourcePath = this.normalizeSourcePath(asset.sourcePath);
      if (!inventory.has(sourcePath)) throw new Error('Parser attachment was not present in the retained source inventory.');
      if (ids.has(asset.id)) throw new Error('Parser produced duplicate attachment identities.');
      ids.add(asset.id);
      const mimeType = String(asset.mimeType || 'application/octet-stream').slice(0, 128);
      return { ...asset, sourcePath, mimeType };
    });
  }

  private async persistAssetObjects(job: GenerationJob, assets: ParsedAsset[], heartbeatLost: () => boolean): Promise<void> {
    for (const asset of assets) {
      if (heartbeatLost()) return;
      const digest = createHash('sha256').update(asset.buffer).digest('hex');
      const key = 'native-allure/assets/' + job.id + '/' + digest;
      const canUpload = await this.dataSource.transaction(async (manager) => {
        const existing = await manager.query(
          'SELECT state FROM test_run_report_objects WHERE "storageKey" = $1 FOR UPDATE',
          [key],
        ) as Array<{ state: string }>;
        if (existing[0]?.state === 'deleting') {
          throw new Error('Attachment cleanup is in progress; generation will retry.');
        }
        const rows = await manager.query(
          `INSERT INTO test_run_report_objects ("storageKey", digest, "objectType", state, metadata)
           VALUES ($1, $2, 'attachment', 'staging', $3::jsonb)
           ON CONFLICT ("storageKey") DO UPDATE SET
             state = CASE WHEN test_run_report_objects.state = 'owned' THEN 'owned' ELSE 'staging' END,
             metadata = EXCLUDED.metadata, "updatedAt" = now()
           RETURNING state`,
          [key, digest, JSON.stringify({ generationId: job.id, assetId: asset.id })],
        ) as Array<{ state: string }>;
        return rows[0]?.state !== 'owned';
      });
      if (canUpload) await this.storage.upload(asset.buffer, key, 'application/octet-stream');
      (asset as any).storageKey = key;
    }
  }

  private async publish(
    job: GenerationJob,
    sourceScenarios: ReportScenarioDetail[],
    assets: ParsedAsset[],
    parserDiagnostics: string[],
    heartbeatLost: () => boolean,
  ): Promise<void> {
    const diagnostics = this.safeDiagnostics(parserDiagnostics);
    const scenarioIds = new Set<string>();
    const scenarios = sourceScenarios.map((source) => {
      const detail = sanitizeReportDetail(source);
      const id = detail.id;
      if (typeof id !== 'string' || !id || id.length > 256 || scenarioIds.has(id)) {
        throw new Error('Parser produced an invalid or duplicate stable scenario identity.');
      }
      scenarioIds.add(id);
      return { id, detail };
    });
    const total = scenarios.length + assets.length;
    await this.dataSource.transaction(async (manager) => {
      if (heartbeatLost()) throw new Error('Worker heartbeat was lost before report publication.');
      const leased = await manager.query(
        `SELECT id FROM test_run_report_generations
         WHERE id = $1 AND status = 'processing' AND "leaseToken" = $2::uuid AND "leaseExpiresAt" > now()
         FOR UPDATE`,
        [job.id, job.leaseToken],
      ) as Array<{ id: string }>;
      if (!leased.length) throw new Error('Worker lease was lost before report publication.');
      const fences = await manager.query(
        `SELECT e."reportAttemptId"::text AS "attemptId", s."attemptId"::text AS "stateAttemptId",
                s."sourceId"::text AS "sourceId", s."pendingGenerationId"::text AS "pendingGenerationId"
         FROM test_run_executions e JOIN test_run_report_states s ON s."testRunExecutionId" = e.id
         WHERE e.id = $1 FOR UPDATE OF e, s`,
        [job.testRunExecutionId],
      ) as Array<Record<string, string>>;
      const fence = fences[0];
      if (!fence || fence.attemptId !== job.attemptId || fence.stateAttemptId !== job.attemptId ||
          fence.sourceId !== job.sourceId || fence.pendingGenerationId !== job.id) {
        await manager.query(
          `UPDATE test_run_report_generations SET status = 'superseded', "leaseToken" = NULL,
             "leaseExpiresAt" = NULL, "updatedAt" = now() WHERE id = $1 AND "leaseToken" = $2::uuid`,
          [job.id, job.leaseToken],
        );
        return;
      }

      // Serialize publication with orphan cleanup, including slow uploads whose
      // staging rows have aged past the sweep threshold. A deletion claim must
      // finish before a retry uploads again; never publish deleted object bytes.
      for (const storageKey of [...new Set(assets.map((asset) => (asset as any).storageKey as string))].sort()) {
        const objects = await manager.query(
          'SELECT state FROM test_run_report_objects WHERE "storageKey" = $1 FOR UPDATE', [storageKey],
        ) as Array<{ state: string }>;
        if (!objects[0] || objects[0].state === 'deleting') {
          throw new Error('Attachment cleanup raced publication; generation will retry.');
        }
      }
      await manager.query('DELETE FROM test_run_report_scenarios WHERE "generationId" = $1', [job.id]);
      await manager.query('DELETE FROM test_run_report_attachments WHERE "generationId" = $1', [job.id]);
      for (const scenario of scenarios) {
        if (heartbeatLost()) throw new Error('Worker heartbeat was lost during report publication.');
        const detail = scenario.detail;
        await manager.query(
          `INSERT INTO test_run_report_scenarios
            (id, "generationId", name, "fullName", "originalUuid", "historyId", bundle, status,
             "durationMs", start, stop, suite, tags, parameters, mapping, "testCaseId", "tcRefId",
             "attemptCount", flaky, muted, detail)
           VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::text[], $13::text[],
             $14::jsonb, $15, $16, $17, $18, $19, $20, $21::jsonb)`,
          [
            scenario.id, job.id, detail.name, detail.fullName, detail.uuid, detail.historyId,
            detail.bundle, detail.status, detail.durationMs, detail.start, detail.stop,
            detail.suite ?? [], detail.tags ?? [], JSON.stringify(detail.parameters ?? []),
            detail.mapping, detail.testCaseId, detail.tcRefId, Math.max(1, Number(detail.attemptCount ?? 1)),
            Boolean(detail.flaky), Boolean(detail.muted), JSON.stringify(detail),
          ],
        );
      }
      for (const asset of assets) {
        if (heartbeatLost()) throw new Error('Worker heartbeat was lost during report publication.');
        const storageKey = (asset as any).storageKey as string;
        await manager.query(
          `INSERT INTO test_run_report_attachments (id, "generationId", "sourcePath", "mimeType", size, "storageKey")
           VALUES ($1, $2::uuid, $3, $4, $5, $6)`,
          [asset.id, job.id, asset.sourcePath, asset.mimeType, asset.buffer.length, storageKey],
        );
        await manager.query(
          `UPDATE test_run_report_objects SET state = 'owned', "updatedAt" = now() WHERE "storageKey" = $1`,
          [storageKey],
        );
      }
      await manager.query(
        `UPDATE test_run_report_generations
         SET status = 'ready', "progressCompleted" = $3, "progressTotal" = $3, diagnostics = $4::jsonb,
             "failureCode" = NULL, "leaseToken" = NULL, "leaseExpiresAt" = NULL, "heartbeatAt" = now(), "updatedAt" = now()
         WHERE id = $1 AND "leaseToken" = $2::uuid`,
        [job.id, job.leaseToken, total, JSON.stringify(diagnostics)],
      );
      await manager.query(
        `UPDATE test_run_report_states
         SET "previousGenerationId" = COALESCE("currentGenerationId", "previousGenerationId"),
             "currentGenerationId" = $2, "pendingGenerationId" = NULL, status = 'ready', reason = NULL, "updatedAt" = now()
         WHERE "testRunExecutionId" = $1 AND "attemptId" = $3::uuid AND "sourceId" = $4 AND "pendingGenerationId" = $2`,
        [job.testRunExecutionId, job.id, job.attemptId, job.sourceId],
      );
    });
  }

  private async heartbeat(job: GenerationJob): Promise<boolean> {
    const result = await this.dataSource.query(
      `UPDATE test_run_report_generations SET "leaseExpiresAt" = now() + interval '120 seconds',
          "heartbeatAt" = now(), "updatedAt" = now()
       WHERE id = $1 AND status = 'processing' AND "leaseToken" = $2::uuid AND "leaseExpiresAt" > now()
       RETURNING id`,
      [job.id, job.leaseToken],
    );
    const rows = this.mutationRows<{ id: string }>(result);
    return rows.length > 0;
  }

  private async markSuperseded(job: GenerationJob): Promise<void> {
    await this.dataSource.query(
      `UPDATE test_run_report_generations SET status = 'superseded', "leaseToken" = NULL,
          "leaseExpiresAt" = NULL, "updatedAt" = now()
       WHERE id = $1 AND status = 'processing' AND "leaseToken" = $2::uuid`,
      [job.id, job.leaseToken],
    );
  }

  private async retryOrFail(job: GenerationJob): Promise<void> {
    const terminal = job.attemptCount >= MAX_RETRIES;
    const delaySeconds = Math.min(900, 5 * Math.pow(2, Math.max(0, job.attemptCount - 1)));
    await this.dataSource.query(
      `UPDATE test_run_report_generations
       SET status = $3, "failureCode" = $4,
           diagnostics = CASE WHEN $3 = 'failed' THEN '["generation_failed"]'::jsonb ELSE diagnostics END,
           "nextAttemptAt" = CASE WHEN $3 = 'queued' THEN now() + ($5 * interval '1 second') ELSE "nextAttemptAt" END,
           "leaseToken" = NULL, "leaseExpiresAt" = NULL, "updatedAt" = now()
       WHERE id = $1 AND status = 'processing' AND "leaseToken" = $2::uuid`,
      [job.id, job.leaseToken, terminal ? 'failed' : 'queued', terminal ? 'generation_failed' : null, delaySeconds],
    );
    if (terminal) {
      await this.dataSource.query(
        `UPDATE test_run_report_states SET status = 'failed', reason = 'generation_failed', "updatedAt" = now()
         WHERE "testRunExecutionId" = $1 AND "pendingGenerationId" = $2`,
        [job.testRunExecutionId, job.id],
      );
    }
  }

  private async sweepStagedOrphans(): Promise<void> {
    await this.dataSource.query(`
      WITH orphaned AS (
        SELECT o."storageKey" FROM test_run_report_objects o
        WHERE o.state IN ('staging', 'owned') AND o."updatedAt" < now() - interval '1 hour'
          AND NOT EXISTS (SELECT 1 FROM test_run_report_sources s WHERE s."storageKey" = o."storageKey")
          AND NOT EXISTS (SELECT 1 FROM test_run_report_attachments a WHERE a."storageKey" = o."storageKey")
          AND NOT EXISTS (SELECT 1 FROM test_run_report_cleanup_tasks c WHERE c."storageKey" = o."storageKey")
        ORDER BY o."updatedAt" LIMIT 50 FOR UPDATE SKIP LOCKED
      ), queued AS (
        INSERT INTO test_run_report_cleanup_tasks ("storageKey")
        SELECT "storageKey" FROM orphaned ON CONFLICT ("storageKey") DO NOTHING
        RETURNING "storageKey"
      )
      UPDATE test_run_report_objects o SET state = 'deleting', "updatedAt" = now()
      FROM queued WHERE o."storageKey" = queued."storageKey"
    `);
  }

  private async processOneCleanup(): Promise<void> {
    const leaseToken = randomUUID();
    const claimed = await this.dataSource.transaction(async (manager) => {
      const result = await manager.query(
        `WITH candidate AS (
           SELECT id FROM test_run_report_cleanup_tasks
           WHERE "nextAttemptAt" <= now() AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" < now())
           ORDER BY "nextAttemptAt", id FOR UPDATE SKIP LOCKED LIMIT 1
         )
         UPDATE test_run_report_cleanup_tasks c
         SET "leaseToken" = $1::uuid, "leaseExpiresAt" = now() + interval '120 seconds', "attemptCount" = c."attemptCount" + 1
         FROM candidate WHERE c.id = candidate.id
         RETURNING c.id, c."storageKey"`,
        [leaseToken],
      );
      const rows = this.mutationRows<{ id: number; storageKey: string }>(result);
      if (!rows[0]) return null;
      await manager.query('SELECT "storageKey" FROM test_run_report_objects WHERE "storageKey" = $1 FOR UPDATE', [rows[0].storageKey]);
      const referenced = await manager.query(
        `SELECT EXISTS(SELECT 1 FROM test_run_report_sources WHERE "storageKey" = $1)
           OR EXISTS(SELECT 1 FROM test_run_report_attachments WHERE "storageKey" = $1) AS referenced`,
        [rows[0].storageKey],
      ) as Array<{ referenced: boolean }>;
      if (referenced[0]?.referenced) {
        await manager.query(`UPDATE test_run_report_objects SET state = 'owned', "updatedAt" = now() WHERE "storageKey" = $1`, [rows[0].storageKey]);
        await manager.query('DELETE FROM test_run_report_cleanup_tasks WHERE id = $1 AND "leaseToken" = $2::uuid', [rows[0].id, leaseToken]);
        return null;
      }
      await manager.query(`UPDATE test_run_report_objects SET state = 'deleting', "updatedAt" = now() WHERE "storageKey" = $1`, [rows[0].storageKey]);
      return rows[0];
    });
    if (!claimed) return;
    try {
      await this.storage.delete(claimed.storageKey);
      await this.dataSource.transaction(async (manager) => {
        const referenced = await manager.query(
          `SELECT EXISTS(SELECT 1 FROM test_run_report_sources WHERE "storageKey" = $1)
             OR EXISTS(SELECT 1 FROM test_run_report_attachments WHERE "storageKey" = $1) AS referenced`,
          [claimed.storageKey],
        ) as Array<{ referenced: boolean }>;
        if (referenced[0]?.referenced) {
          // A newly accepted reference may have raced cleanup. Restore the
          // content-addressed object from its retained source on next request.
          await manager.query(`UPDATE test_run_report_objects SET state = 'staging', "updatedAt" = now() WHERE "storageKey" = $1`, [claimed.storageKey]);
        } else {
          await manager.query('DELETE FROM test_run_report_objects WHERE "storageKey" = $1', [claimed.storageKey]);
        }
        await manager.query('DELETE FROM test_run_report_cleanup_tasks WHERE id = $1 AND "leaseToken" = $2::uuid', [claimed.id, leaseToken]);
      });
    } catch (error) {
      this.logger.warn('Report object cleanup failed for key ' + claimed.storageKey + ': ' + (error instanceof Error ? error.message : 'unknown'));
      await this.dataSource.query(
        `UPDATE test_run_report_cleanup_tasks SET "leaseToken" = NULL, "leaseExpiresAt" = NULL,
            "nextAttemptAt" = now() + LEAST(3600, 5 * power(2, LEAST("attemptCount", 9))) * interval '1 second',
            "lastErrorCode" = 'object_delete_failed'
         WHERE id = $1 AND "leaseToken" = $2::uuid`,
        [claimed.id, leaseToken],
      );
    }
  }

  private normalizeSourcePath(path: string): string {
    const normalized = path.replace(/\\/g, '/');
    if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || normalized.split('/').some((part) => part === '..')) {
      throw new Error('Parser returned an unsafe attachment path.');
    }
    return normalized.split('/').filter((part) => part && part !== '.').join('/');
  }

  private safeDiagnostics(values: string[] | undefined): string[] {
    if (!Array.isArray(values)) return [];
    return [...new Set(values.slice(0, 100).map((value) =>
      String(value) === GENERATED_IMPORT_DIAGNOSTIC
        ? GENERATED_IMPORT_DIAGNOSTIC
        : /^[a-z0-9_.-]{1,64}$/i.test(String(value)) ? String(value) : 'report_details_omitted',
    ))];
  }

  private readConcurrency(value: string | undefined): number {
    const requested = Number(value ?? 1);
    return Number.isInteger(requested) ? Math.max(1, Math.min(requested, 4)) : 1;
  }

  private mutationRows<T>(result: unknown): T[] {
    // TypeORM returns [rows, rowCount] for PostgreSQL UPDATE ... RETURNING
    // (including CTE updates), while INSERT/SELECT return the flat row array.
    if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') {
      return result[0] as T[];
    }
    return Array.isArray(result) ? result as T[] : [];
  }
}
