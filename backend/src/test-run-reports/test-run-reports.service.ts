import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { MAX_INGEST_UPLOAD_BYTES } from '../test-runs/artifact-file-types';
import { TestRunReportScenario } from './test-run-report-scenario.entity';
import type {
  AllureOutcome,
  ReportAttachment,
  ReportFixture,
  ReportParameter,
  RegenerateTestRunReport,
  ReportScenarioAttempt,
  ReportScenarioDetail,
  ReportScenarioFilters,
  ReportScenarioPage,
  ReportScenarioSummary,
  ReportStep,
  TestRunReportOverview,
} from '@testsaurus/shared';
import { StorageService } from '../storage/storage.service';

export interface StagedReportSource {
  key: string;
  digest: string;
  hasAllure: boolean;
}

export interface SafeAttachment {
  buffer: Buffer;
  contentType: string;
  filename: string;
  inline: boolean;
}

export interface ReportRetryState {
  attemptId: string;
  sourceId: string | null;
  currentGenerationId: string | null;
  previousGenerationId: string | null;
  pendingGenerationId: string | null;
  pendingStatus: string | null;
  status: string;
  reason: string | null;
}

type InventoryEntry = { path: string; compressedSize: number; uncompressedSize: number };
type ExecutionContextRow = {
  projectId: number;
  runId: number;
  runName: string;
  executionId: number;
  build: number;
  attemptId: string;
  githubAttempt: number | null;
  workflowName: string | null;
  branch: string | null;
  commit: string | null;
  githubWorkflowUrl: string | null;
  startedAt: Date | string | null;
  finishedAt: Date | string | null;
};

const REPORT_PARSER_VERSION = 1;
const GENERATED_IMPORT_DIAGNOSTIC = 'Imported generated Allure report: original result UUIDs, parameter display modes and fixture relationships may be unavailable.';
const MAX_ZIP_BYTES = MAX_INGEST_UPLOAD_BYTES;
const MAX_CENTRAL_DIRECTORY_BYTES = MAX_ZIP_BYTES;
const MAX_ARCHIVE_ENTRIES = 10_000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const MAX_REPORT_JSON_BYTES = 4 * 1024 * 1024;
const MAX_SERVED_ATTACHMENT_BYTES = 32 * 1024 * 1024;
const MAX_SANITIZED_ARRAY_ITEMS = 10_000;
const MAX_SANITIZED_TREE_DEPTH = 32;

const OUTCOMES: AllureOutcome[] = ['passed', 'failed', 'broken', 'skipped', 'unknown'];

@Injectable()
export class TestRunReportsService {
  private readonly logger = new Logger(TestRunReportsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
  ) {}

  /** Validate the complete archive within fixed bounds, then retain immutable bytes. */
  async stageSource(buffer: Buffer): Promise<StagedReportSource> {
    if (!Buffer.isBuffer(buffer) || buffer.length < 22 || buffer.length > MAX_ZIP_BYTES) {
      throw new BadRequestException('Allure source archive is empty or exceeds the allowed size.');
    }

    const inventory = this.inspectCentralDirectory(buffer);
    const digest = createHash('sha256').update(buffer).digest('hex');
    const key = 'native-allure/sources/sha256/' + digest + '.zip';
    const hasAllure = inventory.some((entry) => /(^|\/)[^/]+-result\.json$/i.test(entry.path));
    // Keep request work bounded to the upload bytes and ZIP central directory.
    // Allure decompression and normalization belong to the recoverable worker;
    // JUnit-only ZIPs retain the existing ingest size behavior.
    if (!hasAllure) return { key, digest, hasAllure };
    const metadata = { manifestVersion: 1, inventory, hasAllure };

    // Register before the upload. If the process dies after the write, the
    // periodic orphan sweep can still find and remove this object.
    const shouldUpload = await this.dataSource.transaction(async (manager) => {
      const existing = await manager.query(
        'SELECT state FROM test_run_report_objects WHERE "storageKey" = $1 FOR UPDATE',
        [key],
      ) as Array<{ state: string }>;
      if (existing[0]?.state === 'deleting') {
        const activeCleanup = await manager.query(
          'SELECT id FROM test_run_report_cleanup_tasks WHERE "storageKey" = $1 AND "leaseExpiresAt" > now() FOR UPDATE',
          [key],
        ) as Array<{ id: number }>;
        if (activeCleanup.length) {
          throw new ConflictException('Allure source cleanup is in progress; retry the upload.');
        }
        await manager.query('DELETE FROM test_run_report_cleanup_tasks WHERE "storageKey" = $1', [key]);
      }
      const rows = await manager.query(
        `INSERT INTO test_run_report_objects ("storageKey", digest, "objectType", state, metadata)
         VALUES ($1, $2, 'source', 'staging', $3::jsonb)
         ON CONFLICT ("storageKey") DO UPDATE SET
           state = CASE WHEN test_run_report_objects.state = 'owned' THEN 'owned' ELSE 'staging' END,
           metadata = EXCLUDED.metadata, "updatedAt" = now()
         RETURNING state`,
        [key, digest, JSON.stringify(metadata)],
      ) as Array<{ state: string }>;
      return rows[0]?.state !== 'owned';
    });

    if (shouldUpload) await this.storage.upload(buffer, key, 'application/zip');
    return { key, digest, hasAllure };
  }

  /** Bind retained bytes and queue generation atomically with the caller's ingest transaction. */
  async acceptSource(
    executionId: number,
    attemptId: string,
    source: StagedReportSource,
    manager?: EntityManager,
  ): Promise<void> {
    const bind = async (transaction: EntityManager) => {
      if (!/^[a-f0-9]{64}$/i.test(source.digest) ||
          source.key !== 'native-allure/sources/sha256/' + source.digest + '.zip') {
        throw new BadRequestException('Invalid retained Allure source identity.');
      }
      const executions = await transaction.query(
        `SELECT e.id, e."testRunId", e."executionIndex", e."reportAttemptId"::text AS "attemptId",
                e."reportGithubAttempt", e."githubRunId", e."workflowName", e.branch, e.commit,
                e."githubWorkflowUrl", e."startedAt", e."finishedAt", r.name AS "runName"
         FROM test_run_executions e JOIN test_runs r ON r.id = e."testRunId"
         WHERE e.id = $1 FOR UPDATE OF r, e`,
        [executionId],
      ) as Array<Record<string, any>>;
      const execution = executions[0];
      if (!execution) throw new NotFoundException('Execution for Allure source was not found.');
      if (execution.attemptId.toLowerCase() !== attemptId.toLowerCase()) {
        throw new ConflictException('Allure source belongs to a superseded execution attempt.');
      }

      const objectRows = source.hasAllure
        ? await transaction.query(
          'SELECT metadata, state FROM test_run_report_objects WHERE "storageKey" = $1 FOR UPDATE',
          [source.key],
        ) as Array<{ metadata: Record<string, unknown>; state: string }>
        : [];
      if (source.hasAllure && (!objectRows[0] || objectRows[0].state === 'deleting')) {
        throw new ConflictException('Retained Allure source is no longer available.');
      }
      const metadata = objectRows[0]?.metadata ?? {};
      const inventory = Array.isArray(metadata.inventory) ? metadata.inventory : [];
      const mappingItems = await transaction.query(
        `SELECT i.id, i."testCaseId", i."tcRefId", COALESCE(i."snapshotTitle", '') AS title
         FROM test_run_items i WHERE i."testRunExecutionId" = $1 ORDER BY i.id`,
        [execution.id],
      ) as Array<{ id: number; testCaseId: number; tcRefId: string | null; title: string }>;
      const executionSnapshot = {
        executionId: execution.id,
        runName: execution.runName,
        build: execution.executionIndex,
        attemptId: execution.attemptId,
        githubAttempt: execution.reportGithubAttempt ?? null,
        githubRunId: execution.githubRunId ?? null,
        workflowName: execution.workflowName ?? null,
        branch: execution.branch ?? null,
        commit: execution.commit ?? null,
        githubWorkflowUrl: execution.githubWorkflowUrl ?? null,
        startedAt: execution.startedAt ? new Date(execution.startedAt).toISOString() : null,
        finishedAt: execution.finishedAt ? new Date(execution.finishedAt).toISOString() : null,
      };

      const sourceRows = await transaction.query(
        `INSERT INTO test_run_report_sources
          ("testRunId", "testRunExecutionId", "attemptId", digest, "storageKey", "hasAllure",
           "manifestVersion", "entryInventory", diagnostics, "executionSnapshot", "mappingItems", "githubRunAttempt")
         VALUES ($1, $2, $3::uuid, $4, $5, $6, 1, $7::jsonb, '[]'::jsonb, $8::jsonb, $9::jsonb, $10)
         ON CONFLICT ("testRunExecutionId", "attemptId", "githubRunAttempt", digest)
         DO UPDATE SET "updatedAt" = now()
         RETURNING id::text AS id`,
        [execution.testRunId, execution.id, attemptId, source.digest, source.key, source.hasAllure,
          JSON.stringify(inventory), JSON.stringify(executionSnapshot), JSON.stringify(mappingItems), execution.reportGithubAttempt ?? 1],
      ) as Array<{ id: string }>;
      const sourceId = sourceRows[0].id;
      if (source.hasAllure) {
        await transaction.query(
          `UPDATE test_run_report_objects SET state = 'owned', "updatedAt" = now()
           WHERE "storageKey" = $1`,
          [source.key],
        );
      }

      const priorStates = await transaction.query(
        'SELECT * FROM test_run_report_states WHERE "testRunExecutionId" = $1 FOR UPDATE',
        [execution.id],
      ) as Array<Record<string, unknown>>;
      const prior = priorStates[0];
      const isSameRevision = String(prior?.attemptId ?? '').toLowerCase() === attemptId.toLowerCase() && prior?.sourceId === sourceId;
      let generationId: string | null = null;
      let generationStatus: string | null = null;

      if (source.hasAllure) {
        const known = await transaction.query(
          `SELECT id::text AS id, status FROM test_run_report_generations
           WHERE "sourceId" = $1 AND "parserVersion" = $2
           ORDER BY "createdAt" DESC LIMIT 1`,
          [sourceId, REPORT_PARSER_VERSION],
        ) as Array<{ id: string; status: string }>;
        if (known.length) {
          generationId = known[0].id;
          generationStatus = known[0].status;
        } else {
          const created = await transaction.query(
            `INSERT INTO test_run_report_generations
              ("sourceId", "testRunId", "testRunExecutionId", "attemptId", "parserVersion", status)
             VALUES ($1, $2, $3, $4::uuid, $5, 'queued') RETURNING id::text AS id, status`,
            [sourceId, execution.testRunId, execution.id, attemptId, REPORT_PARSER_VERSION],
          ) as Array<{ id: string; status: string }>;
          generationId = created[0].id;
          generationStatus = created[0].status;
        }
      }

      if (isSameRevision && (prior.currentGenerationId === generationId || prior.pendingGenerationId === generationId)) {
        return;
      }

      const previousGenerationId = isSameRevision
        ? (prior.previousGenerationId as string | null)
        : ((prior?.currentGenerationId as string | null) ?? (prior?.previousGenerationId as string | null) ?? null);
      const generationReady = generationStatus === 'ready';
      const currentGenerationId = isSameRevision
        ? ((prior.currentGenerationId as string | null) ?? (generationReady ? generationId : null))
        : (generationReady ? generationId : null);
      const pendingGenerationId = source.hasAllure && !generationReady ? generationId : null;
      const status = source.hasAllure ? (generationReady ? 'ready' : (generationStatus ?? 'queued')) : 'unavailable';
      const reason = source.hasAllure ? null : 'no_allure_results';
      await transaction.query(
        `INSERT INTO test_run_report_states
          ("testRunExecutionId", "attemptId", "sourceId", "currentGenerationId", "previousGenerationId",
           "pendingGenerationId", status, reason, "updatedAt")
         VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, now())
         ON CONFLICT ("testRunExecutionId") DO UPDATE SET
           "attemptId" = EXCLUDED."attemptId", "sourceId" = EXCLUDED."sourceId",
           "currentGenerationId" = EXCLUDED."currentGenerationId",
           "previousGenerationId" = EXCLUDED."previousGenerationId",
           "pendingGenerationId" = EXCLUDED."pendingGenerationId", status = EXCLUDED.status,
           reason = EXCLUDED.reason, "updatedAt" = now()`,
        [execution.id, attemptId, sourceId, currentGenerationId, previousGenerationId, pendingGenerationId, status, reason],
      );
    };

    if (manager) return bind(manager);
    return this.dataSource.transaction(bind);
  }

  /** Rotate the report fence as soon as a build is dispatched again. */
  async beginAttempt(executionId: number, attemptId: string, manager?: EntityManager, force = false): Promise<void> {
    const rotate = async (transaction: EntityManager) => {
      const rows = await transaction.query(
        `SELECT id, "testRunId", "reportAttemptId"::text AS "attemptId"
         FROM test_run_executions WHERE id = $1 FOR UPDATE`,
        [executionId],
      ) as Array<{ id: number; testRunId: number; attemptId: string }>;
      if (!rows[0]) throw new NotFoundException('Execution was not found.');
      if (rows[0].attemptId.toLowerCase() !== attemptId.toLowerCase()) {
        throw new ConflictException('The report attempt must match the execution attempt.');
      }
      const stateRows = await transaction.query(
        'SELECT * FROM test_run_report_states WHERE "testRunExecutionId" = $1 FOR UPDATE',
        [executionId],
      ) as Array<Record<string, unknown>>;
      const prior = stateRows[0];
      if (prior?.attemptId === attemptId && !force) return;
      const previous = (prior?.currentGenerationId as string | null) ??
        (prior?.previousGenerationId as string | null) ?? null;
      await transaction.query(
        `INSERT INTO test_run_report_states
          ("testRunExecutionId", "attemptId", "sourceId", "currentGenerationId", "previousGenerationId",
           "pendingGenerationId", status, reason, "updatedAt")
         VALUES ($1, $2::uuid, NULL, NULL, $3, NULL, 'unavailable', 'awaiting_evidence', now())
         ON CONFLICT ("testRunExecutionId") DO UPDATE SET
           "attemptId" = EXCLUDED."attemptId", "sourceId" = NULL, "currentGenerationId" = NULL,
           "previousGenerationId" = EXCLUDED."previousGenerationId", "pendingGenerationId" = NULL,
           status = 'unavailable', reason = 'awaiting_evidence', "updatedAt" = now()`,
        [executionId, attemptId, previous],
      );
      await transaction.query(
        `UPDATE test_run_report_generations SET status = 'superseded', "leaseToken" = NULL,
           "leaseExpiresAt" = NULL, "updatedAt" = now()
         WHERE "testRunExecutionId" = $1 AND ("attemptId" <> $2::uuid OR $3) AND status IN ('queued', 'processing')`,
        [executionId, attemptId, force],
      );
    };
    if (manager) return rotate(manager);
    return this.dataSource.transaction(rotate);
  }

  async reserveGithubRetry(executionId: number, attemptId: string, manager: EntityManager): Promise<ReportRetryState | null> {
    const states = await manager.query(
      `SELECT s.*, g.status AS "pendingStatus" FROM test_run_report_states s
       LEFT JOIN test_run_report_generations g ON g.id = s."pendingGenerationId"
       WHERE s."testRunExecutionId" = $1 FOR UPDATE OF s`, [executionId],
    ) as ReportRetryState[];
    await this.beginAttempt(executionId, attemptId, manager, true);
    return states[0] ?? null;
  }

  /** A rejected GitHub request restores evidence, without reviving an old worker lease. */
  async cancelGithubRetry(executionId: number, previous: ReportRetryState | null, manager: EntityManager): Promise<void> {
    if (!previous) {
      await manager.query('DELETE FROM test_run_report_states WHERE "testRunExecutionId" = $1', [executionId]);
      return;
    }
    let pending = previous.pendingGenerationId;
    let status = previous.status;
    if (pending && (previous.pendingStatus === 'queued' || previous.pendingStatus === 'processing')) {
      const jobs = await manager.query(
        `INSERT INTO test_run_report_generations
          ("sourceId", "testRunId", "testRunExecutionId", "attemptId", "parserVersion", status)
         SELECT "sourceId", "testRunId", "testRunExecutionId", "attemptId", "parserVersion", 'queued'
         FROM test_run_report_generations WHERE id = $1 RETURNING id`, [pending],
      ) as Array<{ id: string }>;
      pending = jobs[0]?.id ?? null;
      status = pending ? 'queued' : previous.currentGenerationId ? 'ready' : 'unavailable';
    }
    await manager.query(
      `UPDATE test_run_report_states SET "attemptId" = $2, "sourceId" = $3,
         "currentGenerationId" = $4, "previousGenerationId" = $5, "pendingGenerationId" = $6,
         status = $7, reason = $8, "updatedAt" = now() WHERE "testRunExecutionId" = $1`,
      [executionId, previous.attemptId, previous.sourceId, previous.currentGenerationId,
        previous.previousGenerationId, pending, status, previous.reason],
    );
  }

  /** A correlated retry may recover a previously uncorrelated slot, without rebinding a newer source. */
  async recoverCorrelatedSource(
    executionId: number,
    attemptId: string,
    source: StagedReportSource,
    manager: EntityManager,
  ): Promise<void> {
    const states = await manager.query(
      `SELECT s."attemptId"::text AS "attemptId", s."sourceId", s.reason
       FROM test_run_executions e JOIN test_runs r ON r.id = e."testRunId"
       JOIN test_run_report_states s ON s."testRunExecutionId" = e.id
       WHERE e.id = $1 AND e."reportAttemptId" = $2::uuid FOR UPDATE OF r, e, s`,
      [executionId, attemptId],
    ) as Array<{ attemptId: string; sourceId: string | null; reason: string | null }>;
    const state = states[0];
    // A duplicate may only recover an explicitly uncorrelated slot. Once a
    // source is bound, duplicate deliveries must never replace that revision.
    if (state?.attemptId.toLowerCase() === attemptId.toLowerCase() &&
        !state.sourceId && state.reason === 'uncorrelated_evidence') {
      await this.acceptSource(executionId, attemptId, source, manager);
    }
  }

  /** Keep legacy ZIP result ingestion intact without treating uncorrelated evidence as a native report source. */
  async markUncorrelatedEvidence(executionId: number, attemptId: string, manager?: EntityManager): Promise<void> {
    const mark = async (transaction: EntityManager) => {
      const executions = await transaction.query(
        `SELECT e.id, e."testRunId", e."reportAttemptId"::text AS "attemptId"
         FROM test_run_executions e JOIN test_runs r ON r.id = e."testRunId"
         WHERE e.id = $1 FOR UPDATE OF r, e`,
        [executionId],
      ) as Array<{ id: number; testRunId: number; attemptId: string }>;
      if (!executions[0]) throw new NotFoundException('Execution was not found.');
      if (executions[0].attemptId.toLowerCase() !== attemptId.toLowerCase()) {
        throw new ConflictException('The report attempt must match the execution attempt.');
      }

      const stateRows = await transaction.query(
        'SELECT * FROM test_run_report_states WHERE "testRunExecutionId" = $1 FOR UPDATE',
        [executionId],
      ) as Array<Record<string, unknown>>;
      const prior = stateRows[0];
      const previousGenerationId = (prior?.currentGenerationId as string | null) ??
        (prior?.previousGenerationId as string | null) ?? null;
      await transaction.query(
        `INSERT INTO test_run_report_states
          ("testRunExecutionId", "attemptId", "sourceId", "currentGenerationId", "previousGenerationId",
           "pendingGenerationId", status, reason, "updatedAt")
         VALUES ($1, $2::uuid, NULL, NULL, $3, NULL, 'unavailable', 'uncorrelated_evidence', now())
         ON CONFLICT ("testRunExecutionId") DO UPDATE SET
           "attemptId" = EXCLUDED."attemptId", "sourceId" = NULL, "currentGenerationId" = NULL,
           "previousGenerationId" = EXCLUDED."previousGenerationId", "pendingGenerationId" = NULL,
           status = 'unavailable', reason = 'uncorrelated_evidence', "updatedAt" = now()`,
        [executionId, attemptId, previousGenerationId],
      );
      await transaction.query(
        `UPDATE test_run_report_generations SET status = 'superseded', "leaseToken" = NULL,
           "leaseExpiresAt" = NULL, "updatedAt" = now()
         WHERE "testRunExecutionId" = $1 AND status IN ('queued', 'processing')`,
        [executionId],
      );
    };
    if (manager) return mark(manager);
    return this.dataSource.transaction(mark);
  }

  /** Called from the run deletion transaction before its cascading remove. */
  async deleteRunReports(runId: number, manager?: EntityManager): Promise<void> {
    const remove = async (transaction: EntityManager) => {
      const keys = await transaction.query(
        `SELECT o."storageKey" FROM test_run_report_sources s
           JOIN test_run_report_objects o ON o."storageKey" = s."storageKey" WHERE s."testRunId" = $1
         UNION SELECT o."storageKey" FROM test_run_report_attachments a
           JOIN test_run_report_generations g ON g.id = a."generationId"
           JOIN test_run_report_objects o ON o."storageKey" = a."storageKey" WHERE g."testRunId" = $1`,
        [runId],
      ) as Array<{ storageKey: string }>;
      for (const { storageKey } of keys) {
        await transaction.query(
          `INSERT INTO test_run_report_cleanup_tasks ("storageKey") VALUES ($1)
           ON CONFLICT ("storageKey") DO NOTHING`,
          [storageKey],
        );
        await transaction.query(
          `UPDATE test_run_report_objects SET state = 'deleting', "updatedAt" = now()
           WHERE "storageKey" = $1`,
          [storageKey],
        );
      }
      await transaction.query(
        `DELETE FROM test_run_report_states WHERE "testRunExecutionId" IN
         (SELECT id FROM test_run_executions WHERE "testRunId" = $1)`,
        [runId],
      );
      await transaction.query('DELETE FROM test_run_report_generations WHERE "testRunId" = $1', [runId]);
      await transaction.query('DELETE FROM test_run_report_sources WHERE "testRunId" = $1', [runId]);
    };
    if (manager) return remove(manager);
    return this.dataSource.transaction(remove);
  }

  async getOverview(projectId: number, runId: number, build?: number): Promise<TestRunReportOverview> {
    const execution = await this.resolveExecution(projectId, runId, build);
    const stateRows = await this.dataSource.query(
      `SELECT s.*, s."attemptId"::text AS "stateAttemptId",
              src."attemptId"::text AS "sourceAttemptId",
              CASE WHEN s."attemptId" = $2::uuid AND src."attemptId" = $2::uuid
                THEN src.digest ELSE NULL END AS "sourceDigest",
              CASE WHEN s."attemptId" = $2::uuid AND src."attemptId" = $2::uuid
                THEN src."hasAllure" ELSE false END AS "hasAllure",
              CASE WHEN s."attemptId" = $2::uuid AND src."attemptId" = $2::uuid
                THEN src."executionSnapshot" ELSE '{}'::jsonb END AS "executionSnapshot",
              CASE WHEN s."attemptId" = $2::uuid AND src."attemptId" = $2::uuid
                THEN src.digest ELSE NULL END AS "snapshotDigest",
              pending.status AS "pendingStatus", pending."progressCompleted" AS "progressCompleted",
              pending."progressTotal" AS "progressTotal", pending.diagnostics AS "generationDiagnostics",
              current.status AS "currentStatus", current.diagnostics AS "currentDiagnostics",
              previous.status AS "previousStatus", previous.diagnostics AS "previousDiagnostics"
       FROM test_run_report_states s
       LEFT JOIN test_run_report_sources src ON src.id = s."sourceId"
       LEFT JOIN test_run_report_generations previousGeneration ON previousGeneration.id = s."previousGenerationId"
       LEFT JOIN test_run_report_generations pending ON pending.id = s."pendingGenerationId"
       LEFT JOIN test_run_report_generations current ON current.id = s."currentGenerationId"
       LEFT JOIN test_run_report_generations previous ON previous.id = s."previousGenerationId"
       WHERE s."testRunExecutionId" = $1`,
      [execution.executionId, execution.attemptId],
    ) as Array<Record<string, any>>;
    const state = stateRows[0];
    const attemptMatches = !state || String(state.stateAttemptId).toLowerCase() === execution.attemptId.toLowerCase();
    const currentId = attemptMatches ? (state?.currentGenerationId as string | null) : null;
    const pendingId = attemptMatches ? (state?.pendingGenerationId as string | null) : null;
    const previousId = (state?.previousGenerationId as string | null) ?? null;
    const pendingStatus = state?.pendingStatus as string | null;
    const status = !attemptMatches
      ? 'unavailable'
      : (pendingStatus === 'queued' || pendingStatus === 'processing' || pendingStatus === 'failed')
        ? pendingStatus
        : currentId
          ? 'ready'
          : (state?.status ?? 'unavailable');
    const reason = !attemptMatches
      ? 'awaiting_evidence'
      : status === 'failed'
        ? (state?.failureCode ?? 'generation_failed')
        : (state?.reason ?? (!state ? 'no_source' : null));

    const generation = pendingId ?? currentId;
    const summaryGenerationId = status === 'ready' && !pendingId ? currentId : null;
    const summary = await this.readSummary(summaryGenerationId);
    const facets = summaryGenerationId ? await this.readFacets(summaryGenerationId) : { suites: [], tags: [] };
    const progress = pendingId && state?.progressTotal != null
      ? { completed: Number(state.progressCompleted ?? 0), total: Number(state.progressTotal) }
      : null;
    const snapshotIsCurrent = Boolean(
      attemptMatches && state?.sourceId &&
      String(state.sourceAttemptId ?? '').toLowerCase() === execution.attemptId.toLowerCase(),
    );
    const snapshot = snapshotIsCurrent ? (state?.executionSnapshot ?? {}) : {};
    const diagnostics = this.safeOverviewDiagnostics(
      status === 'failed' ? ['generation_failed'] :
        (pendingId ? state?.generationDiagnostics : state?.currentDiagnostics) ?? [],
    );

    return {
      projectId: execution.projectId,
      runId: execution.runId,
      runName: typeof snapshot.runName === 'string' ? snapshot.runName : execution.runName,
      executionId: execution.executionId,
      build: execution.build,
      status: status as TestRunReportOverview['status'],
      reason,
      generation,
      previousGeneration: pendingId ? (currentId ?? previousId) : previousId,
      sourceRevision: state?.snapshotDigest ?? state?.sourceDigest ?? null,
      generationVersion: REPORT_PARSER_VERSION,
      workflowName: typeof snapshot.workflowName === 'string' ? snapshot.workflowName : execution.workflowName,
      branch: typeof snapshot.branch === 'string' ? snapshot.branch : execution.branch,
      commit: typeof snapshot.commit === 'string' ? snapshot.commit : execution.commit,
      githubWorkflowUrl: this.safeWorkflowUrl(snapshot.githubWorkflowUrl ?? execution.githubWorkflowUrl),
      startedAt: this.toIso(snapshot.startedAt ?? execution.startedAt),
      finishedAt: this.toIso(snapshot.finishedAt ?? execution.finishedAt),
      summary,
      progress,
      suites: facets.suites,
      tags: facets.tags,
      diagnostics,
      canRegenerate: Boolean(state?.sourceId && state?.hasAllure && attemptMatches),
    };
  }

  async getScenarioPage(
    projectId: number,
    runId: number,
    filters: ReportScenarioFilters,
  ): Promise<ReportScenarioPage> {
    const execution = await this.resolveExecution(projectId, runId, filters.build);
    await this.assertGenerationCurrent(execution, filters.generation);
    const page = this.positiveInteger(filters.page, 1, 1_000_000, 'page');
    const limit = this.positiveInteger(filters.limit, 50, 100, 'limit');
    const alias = 'scenario';
    const query = this.dataSource.getRepository(TestRunReportScenario).createQueryBuilder(alias);
    query.where('scenario."generationId" = :generation', { generation: filters.generation });
    if (filters.q?.trim()) {
      const term = filters.q.trim().slice(0, 200).replace(/[\\%_]/g, (value) => '\\' + value);
      query.andWhere(`(scenario.name ILIKE :query ESCAPE E'\\\\' OR scenario."fullName" ILIKE :query ESCAPE E'\\\\' OR scenario."tcRefId" ILIKE :query ESCAPE E'\\\\')`, {
        query: '%' + term + '%',
      });
    }
    if (filters.outcome?.length) {
      if (filters.outcome.some((value) => !OUTCOMES.includes(value))) throw new BadRequestException('Invalid report outcome filter.');
      query.andWhere('scenario.status IN (:...outcomes)', { outcomes: filters.outcome });
    }
    if (filters.suite) query.andWhere(':suite = ANY(scenario.suite)', { suite: filters.suite.slice(0, 256) });
    if (filters.tags?.length) query.andWhere('scenario.tags && :tags', { tags: filters.tags.slice(0, 30).map((tag) => tag.slice(0, 100)) });

    const total = await this.dataSource.getRepository(TestRunReportScenario).count({
      where: { generationId: filters.generation } as never,
    });
    const filtered = await query.getCount();
    const sort = filters.sort ?? 'name';
    if (sort === 'outcome') query.orderBy('scenario.status', 'ASC');
    else if (sort === 'duration') query.orderBy('scenario."durationMs"', 'DESC', 'NULLS LAST');
    else if (sort === 'name') query.orderBy('scenario.name', 'ASC');
    else throw new BadRequestException('Invalid report sort order.');
    query.addOrderBy('scenario.id', 'ASC').skip((page - 1) * limit).take(limit);
    const entities = await query.getMany() as Array<Record<string, any>>;
    const items = entities.map((row) => this.toSummary(row));
    return { items, total, filtered, page, limit, pages: Math.ceil(filtered / limit) };
  }

  async getScenarioDetail(
    projectId: number,
    runId: number,
    build: number,
    generation: string,
    scenarioId: string,
  ): Promise<ReportScenarioDetail> {
    const execution = await this.resolveExecution(projectId, runId, build);
    await this.assertGenerationCurrent(execution, generation);
    const rows = await this.dataSource.query(
      `SELECT detail FROM test_run_report_scenarios
       WHERE id::text = $1 AND "generationId" = $2`,
      [scenarioId, generation],
    ) as Array<{ detail: ReportScenarioDetail }>;
    if (!rows[0]) throw new NotFoundException('Report scenario was not found.');
    return rows[0].detail;
  }

  async getAttachment(
    projectId: number,
    runId: number,
    build: number,
    generation: string,
    attachmentId: string,
  ): Promise<SafeAttachment> {
    const execution = await this.resolveExecution(projectId, runId, build);
    await this.assertGenerationCurrent(execution, generation);
    const rows = await this.dataSource.query(
      `SELECT a."storageKey", a."sourcePath", a."mimeType", a.size
       FROM test_run_report_attachments a
       WHERE a.id = $1 AND a."generationId" = $2`,
      [attachmentId, generation],
    ) as Array<{ storageKey: string; sourcePath: string; mimeType: string; size: number }>;
    if (!rows[0]) throw new NotFoundException('Report attachment is unavailable.');
    if (Number(rows[0].size) > MAX_SERVED_ATTACHMENT_BYTES) {
      throw new NotFoundException('Report attachment is unavailable.');
    }

    const { body } = await this.storage.getObjectStream(rows[0].storageKey);
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of body) {
      const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += part.length;
      if (size > MAX_SERVED_ATTACHMENT_BYTES) {
        body.destroy(new Error('Report attachment exceeded the serving bound.'));
        throw new NotFoundException('Report attachment is unavailable.');
      }
      chunks.push(part);
    }
    const buffer = Buffer.concat(chunks, size);
    const imageType = this.sniffRaster(buffer);
    const requestedType = String(rows[0].mimeType).toLowerCase().split(';')[0].trim();
    const isText = (requestedType === 'text/plain' || requestedType === 'application/json') &&
      size <= 1024 * 1024 && !buffer.includes(0);
    const inline = Boolean(imageType || isText);
    const contentType = imageType ?? (isText ? 'text/plain; charset=utf-8' : 'application/octet-stream');
    const rawName = rows[0].sourcePath.split('/').pop() ?? 'attachment';
    const filename = rawName.replace(/[\r\n"\\]/g, '_').slice(0, 180) || 'attachment';
    return { buffer, contentType, filename, inline };
  }

  async regenerate(projectId: number, runId: number, request: RegenerateTestRunReport): Promise<{ generation: string; status: string }> {
    if (!Number.isInteger(request.build) || request.build < 1) throw new BadRequestException('build must be a positive integer.');
    return this.dataSource.transaction(async (manager) => {
      const execution = await this.resolveExecution(projectId, runId, request.build, manager);
      const stateRows = await manager.query(
        `SELECT s.*, src."hasAllure" FROM test_run_report_states s
         LEFT JOIN test_run_report_sources src ON src.id = s."sourceId"
         WHERE s."testRunExecutionId" = $1 FOR UPDATE OF s`,
        [execution.executionId],
      ) as Array<Record<string, any>>;
      const state = stateRows[0];
      if (!state || String(state.attemptId).toLowerCase() !== execution.attemptId.toLowerCase()) {
        throw new ConflictException('No retained Allure source exists for the current execution attempt.');
      }
      if (!state.sourceId || !state.hasAllure) throw new ConflictException('This execution has no retained Allure results to regenerate.');
      if (request.generation && request.generation !== state.currentGenerationId && request.generation !== state.previousGenerationId) {
        throw new ConflictException('The selected report generation is stale or superseded.');
      }
      if (state.pendingGenerationId) {
        const pending = await manager.query(
          'SELECT id::text AS id, status FROM test_run_report_generations WHERE id = $1',
          [state.pendingGenerationId],
        ) as Array<{ id: string; status: string }>;
        if (pending[0] && (pending[0].status === 'queued' || pending[0].status === 'processing')) {
          return { generation: pending[0].id, status: pending[0].status };
        }
      }
      const created = await manager.query(
        `INSERT INTO test_run_report_generations
          ("sourceId", "testRunId", "testRunExecutionId", "attemptId", "parserVersion", status)
         VALUES ($1, $2, $3, $4::uuid, $5, 'queued') RETURNING id::text AS id, status`,
        [state.sourceId, runId, execution.executionId, execution.attemptId, REPORT_PARSER_VERSION],
      ) as Array<{ id: string; status: string }>;
      await manager.query(
        `UPDATE test_run_report_states SET "pendingGenerationId" = $2, status = 'queued', reason = NULL, "updatedAt" = now()
         WHERE "testRunExecutionId" = $1`,
        [execution.executionId, created[0].id],
      );
      return { generation: created[0].id, status: created[0].status };
    });
  }

  async assertGenerationCurrent(execution: ExecutionContextRow, generation: string): Promise<void> {
    if (!generation || generation.length > 64) throw new BadRequestException('A report generation is required.');
    const rows = await this.dataSource.query(
      `SELECT s."attemptId"::text AS "attemptId", s."currentGenerationId"::text AS current,
              s."previousGenerationId"::text AS previous, s."pendingGenerationId"::text AS pending
       FROM test_run_report_states s WHERE s."testRunExecutionId" = $1`,
      [execution.executionId],
    ) as Array<{ attemptId: string; current: string | null; previous: string | null; pending: string | null }>;
    const state = rows[0];
    const accepted = state && String(state.attemptId).toLowerCase() === execution.attemptId.toLowerCase() &&
      [state.current, state.previous, state.pending].includes(generation);
    if (!accepted) throw new ConflictException('Report generation is stale or superseded; refresh the overview.');
    const jobRows = await this.dataSource.query(
      `SELECT status FROM test_run_report_generations
       WHERE id = $1 AND "testRunExecutionId" = $2`,
      [generation, execution.executionId],
    ) as Array<{ status: string }>;
    if (!jobRows[0]) throw new ConflictException('Report generation is stale or superseded; refresh the overview.');
    if (jobRows[0].status === 'superseded') throw new ConflictException('Report generation is stale or superseded; refresh the overview.');
    if (jobRows[0].status !== 'ready') {
      throw new ConflictException('Report generation is not ready yet; refresh the overview.');
    }
  }

  async resolveExecution(
    projectId: number,
    runId: number,
    build?: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<ExecutionContextRow> {
    if (!Number.isInteger(projectId) || projectId < 1 || !Number.isInteger(runId) || runId < 1) {
      throw new BadRequestException('Invalid project or test run.');
    }
    if (build !== undefined && (!Number.isInteger(build) || build < 1)) {
      throw new BadRequestException('build must be a positive integer.');
    }
    const rows = await manager.query(
      `SELECT r."projectId" AS "projectId", r.id AS "runId", r.name AS "runName",
              e.id AS "executionId", e."executionIndex" AS build,
              e."reportAttemptId"::text AS "attemptId", e."reportGithubAttempt" AS "githubAttempt",
              e."workflowName" AS "workflowName", e.branch AS branch, e.commit AS commit,
              e."githubWorkflowUrl" AS "githubWorkflowUrl", e."startedAt" AS "startedAt",
              e."finishedAt" AS "finishedAt"
       FROM test_runs r JOIN test_run_executions e ON e."testRunId" = r.id
       WHERE r.id = $2 AND r."projectId" = $1
         AND (($3::integer IS NOT NULL AND e."executionIndex" = $3)
           OR ($3::integer IS NULL AND e.id = COALESCE(r."currentExecutionId",
             (SELECT e2.id FROM test_run_executions e2 WHERE e2."testRunId" = r.id
              ORDER BY e2."executionIndex" DESC LIMIT 1))))
       LIMIT 1`,
      [projectId, runId, build ?? null],
    ) as ExecutionContextRow[];
    if (!rows[0]) throw new NotFoundException('Test run build was not found in this project.');
    return rows[0];
  }

  private async readSummary(generationId: string | null): Promise<TestRunReportOverview['summary']> {
    const empty: TestRunReportOverview['summary'] = {
      total: 0, attempts: 0, muted: 0,
      byOutcome: { passed: 0, failed: 0, broken: 0, skipped: 0, unknown: 0 },
      durationMs: null,
      scenarioDurationMs: null,
    };
    if (!generationId) return empty;
    const rows = await this.dataSource.query(
      `SELECT count(*)::int AS total, COALESCE(sum("attemptCount"), 0)::int AS attempts,
              count(*) FILTER (WHERE muted)::int AS muted,
              count(*) FILTER (WHERE status = 'passed')::int AS passed,
              count(*) FILTER (WHERE status = 'failed')::int AS failed,
              count(*) FILTER (WHERE status = 'broken')::int AS broken,
              count(*) FILTER (WHERE status = 'skipped')::int AS skipped,
              count(*) FILTER (WHERE status = 'unknown')::int AS unknown,
              min(start) AS first_start, max(stop) AS last_stop, sum("durationMs") AS scenario_duration
       FROM test_run_report_scenarios WHERE "generationId" = $1`,
      [generationId],
    ) as Array<Record<string, any>>;
    const row = rows[0];
    if (!row) return empty;
    const first = row.first_start == null ? null : Number(row.first_start);
    const last = row.last_stop == null ? null : Number(row.last_stop);
    return {
      total: Number(row.total ?? 0),
      attempts: Number(row.attempts ?? 0),
      muted: Number(row.muted ?? 0),
      byOutcome: {
        passed: Number(row.passed ?? 0), failed: Number(row.failed ?? 0), broken: Number(row.broken ?? 0),
        skipped: Number(row.skipped ?? 0), unknown: Number(row.unknown ?? 0),
      },
      durationMs: first == null || last == null ? null : Math.max(0, last - first),
      scenarioDurationMs: row.scenario_duration == null ? null : Number(row.scenario_duration),
    };
  }

  private async readFacets(generationId: string): Promise<{ suites: string[]; tags: string[] }> {
    const [suiteRows, tagRows] = await Promise.all([
      this.dataSource.query(
        `SELECT DISTINCT value FROM test_run_report_scenarios s, unnest(s.suite) AS value
         WHERE s."generationId" = $1 ORDER BY value LIMIT 100`,
        [generationId],
      ) as Promise<Array<{ value: string }>>,
      this.dataSource.query(
        `SELECT DISTINCT value FROM test_run_report_scenarios s, unnest(s.tags) AS value
         WHERE s."generationId" = $1 ORDER BY value LIMIT 100`,
        [generationId],
      ) as Promise<Array<{ value: string }>>,
    ]);
    return { suites: suiteRows.map((row) => row.value), tags: tagRows.map((row) => row.value) };
  }

  private toSummary(row: Record<string, any>): ReportScenarioSummary {
    return {
      id: row.id,
      name: row.name,
      fullName: row.fullName ?? null,
      uuid: row.originalUuid ?? null,
      historyId: row.historyId ?? null,
      bundle: row.bundle,
      status: row.status,
      durationMs: row.durationMs == null ? null : Number(row.durationMs),
      start: row.start == null ? null : Number(row.start),
      stop: row.stop == null ? null : Number(row.stop),
      suite: row.suite ?? [],
      tags: row.tags ?? [],
      parameters: row.parameters ?? [],
      mapping: row.mapping,
      testCaseId: row.testCaseId ?? null,
      tcRefId: row.tcRefId ?? null,
      attemptCount: Number(row.attemptCount ?? 1),
      flaky: Boolean(row.flaky),
      muted: Boolean(row.muted),
    };
  }

  private positiveInteger(value: number | undefined, fallback: number, max: number, name: string): number {
    if (value === undefined) return fallback;
    if (!Number.isInteger(value) || value < 1) throw new BadRequestException(name + ' must be a positive integer.');
    return Math.min(value, max);
  }

  private toIso(value: Date | string | null): string | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  private safeOverviewDiagnostics(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const allowed = new Set([
      'generation_failed',
      'report_details_omitted',
      'report_detail_sanitized',
      'carried_over_evidence',
      GENERATED_IMPORT_DIAGNOSTIC,
    ]);
    return [...new Set(value.slice(0, 100).filter((item): item is string =>
      typeof item === 'string' && allowed.has(item),
    ))];
  }

  private safeWorkflowUrl(value: unknown): string | null {
    if (typeof value !== 'string' || value.length > 2_048) return null;
    try {
      const url = new URL(value);
      const isRunPath = /^\/[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}\/actions\/runs\/\d+(?:\/attempts\/\d+)?\/?$/i.test(url.pathname);
      if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port ||
          url.username || url.password || !isRunPath) return null;
      return url.toString();
    } catch {
      return null;
    }
  }

  private inspectCentralDirectory(buffer: Buffer): InventoryEntry[] {
    const searchStart = Math.max(0, buffer.length - 65_557);
    let endOffset = -1;
    for (let offset = buffer.length - 22; offset >= searchStart; offset -= 1) {
      if (buffer.readUInt32LE(offset) === 0x06054b50) { endOffset = offset; break; }
    }
    if (endOffset < 0 || endOffset + 22 > buffer.length) throw new BadRequestException('Allure source is not a valid ZIP archive.');
    const entriesOnDisk = buffer.readUInt16LE(endOffset + 8);
    const entryCount = buffer.readUInt16LE(endOffset + 10);
    const directorySize = buffer.readUInt32LE(endOffset + 12);
    const directoryOffset = buffer.readUInt32LE(endOffset + 16);
    const commentLength = buffer.readUInt16LE(endOffset + 20);
    if (entriesOnDisk !== entryCount || entryCount === 0xffff || entryCount > MAX_ARCHIVE_ENTRIES || directorySize === 0xffffffff ||
        directoryOffset === 0xffffffff ||
        directorySize > MAX_CENTRAL_DIRECTORY_BYTES || directoryOffset + directorySize > endOffset ||
        endOffset + 22 + commentLength > buffer.length) {
      throw new BadRequestException('Allure source archive exceeds the supported ZIP bounds.');
    }

    const inventory: InventoryEntry[] = [];
    const paths = new Set<string>();
    let offset = directoryOffset;
    let totalUncompressedSize = 0;
    let totalCompressedSize = 0;
    for (let index = 0; index < entryCount; index += 1) {
      if (offset + 46 > directoryOffset + directorySize || buffer.readUInt32LE(offset) !== 0x02014b50) {
        throw new BadRequestException('Allure source archive has a malformed entry directory.');
      }
      const flags = buffer.readUInt16LE(offset + 8);
      const method = buffer.readUInt16LE(offset + 10);
      const compressedSize = buffer.readUInt32LE(offset + 20);
      const uncompressedSize = buffer.readUInt32LE(offset + 24);
      const nameLength = buffer.readUInt16LE(offset + 28);
      const extraLength = buffer.readUInt16LE(offset + 30);
      const commentSize = buffer.readUInt16LE(offset + 32);
      const externalAttributes = buffer.readUInt32LE(offset + 38);
      const fullLength = 46 + nameLength + extraLength + commentSize;
      if (offset + fullLength > directoryOffset + directorySize || compressedSize === 0xffffffff ||
          uncompressedSize === 0xffffffff || (flags & 1) !== 0 || ![0, 8].includes(method)) {
        throw new BadRequestException('Allure source archive contains an unsupported entry.');
      }
      const rawName = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
      const path = this.normalizeArchivePath(rawName);
      const mode = externalAttributes >>> 16;
      if ((mode & 0o170000) === 0o120000) throw new BadRequestException('Allure source archive contains an unsupported link.');
      if (paths.has(path)) throw new BadRequestException('Allure source archive contains duplicate paths.');
      paths.add(path);
      const isDirectory = path.endsWith('/');
      if (isDirectory && uncompressedSize > 0) {
        throw new BadRequestException('Allure source archive contains an invalid directory entry.');
      }
      if (!isDirectory && uncompressedSize > MAX_ENTRY_UNCOMPRESSED_BYTES) {
        throw new BadRequestException('Allure source archive contains an entry above the per-entry size limit.');
      }
      if (/(?:-result|-container)\.json$/i.test(path) && uncompressedSize > MAX_REPORT_JSON_BYTES) {
        throw new BadRequestException('Allure result or container JSON exceeds the 4 MiB size limit.');
      }
      totalUncompressedSize += uncompressedSize;
      totalCompressedSize += compressedSize;
      if (totalUncompressedSize > MAX_TOTAL_UNCOMPRESSED_BYTES || totalCompressedSize > buffer.length) {
        throw new BadRequestException('Allure source archive exceeds the archive extraction limits.');
      }
      inventory.push({ path, compressedSize, uncompressedSize });
      offset += fullLength;
    }
    if (offset !== directoryOffset + directorySize) throw new BadRequestException('Allure source archive directory length is inconsistent.');
    return inventory;
  }

  private normalizeArchivePath(rawPath: string): string {
    if (!rawPath || rawPath.includes('\0')) throw new BadRequestException('Allure source archive contains an invalid path.');
    const normalized = rawPath.replace(/\\/g, '/');
    if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
      throw new BadRequestException('Allure source archive contains an absolute path.');
    }
    const segments = normalized.split('/');
    if (segments.some((segment) => segment === '..')) throw new BadRequestException('Allure source archive contains a traversal path.');
    const path = segments.filter((segment) => segment !== '' && segment !== '.').join('/') + (normalized.endsWith('/') ? '/' : '');
    if (!path) throw new BadRequestException('Allure source archive contains an invalid path.');
    return path;
  }

  private sniffRaster(buffer: Buffer): string | null {
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    if (buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) return 'image/gif';
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    return null;
  }
}

export function sanitizeReportDetail(detail: ReportScenarioDetail): ReportScenarioDetail {
  const isRecord = (value: unknown): value is Record<string, any> =>
    Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const text = (value: unknown, max: number, fallback = ''): string =>
    typeof value === 'string' ? value.slice(0, max) : fallback;
  const nullableText = (value: unknown, max: number): string | null =>
    value == null ? null : text(value, max);
  const safeInteger = (value: unknown): number | null =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
  const safeOutcome = (value: unknown): AllureOutcome =>
    typeof value === 'string' && OUTCOMES.includes(value as AllureOutcome) ? value as AllureOutcome : 'unknown';
  const boundedArray = (value: unknown): unknown[] =>
    Array.isArray(value) ? value.slice(0, MAX_SANITIZED_ARRAY_ITEMS) : [];

  const safeParameter = (parameter: unknown): ReportParameter | null => {
    if (!isRecord(parameter) || parameter.hidden === true || parameter.mode === 'hidden') return null;
    const mode = parameter.mode === 'masked' || parameter.mode === 'default' ? parameter.mode : undefined;
    return {
      name: text(parameter.name, 256),
      value: mode === 'masked' ? '••••' : text(parameter.value, 4_000),
      ...(mode ? { mode } : {}),
      ...(parameter.excluded === undefined ? {} : { excluded: parameter.excluded === true }),
    };
  };
  const parameters = (items: unknown): ReportParameter[] => boundedArray(items)
    .map(safeParameter)
    .filter((parameter): parameter is ReportParameter => parameter !== null);

  const sanitizeAttachment = (value: unknown): ReportAttachment | null => {
    if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
    return {
      id: text(value.id, 256),
      name: text(value.name, 1_000),
      mimeType: text(value.mimeType, 128, 'application/octet-stream'),
      size: safeInteger(value.size),
      available: value.available === true,
    };
  };
  const attachments = (items: unknown): ReportAttachment[] => boundedArray(items)
    .map(sanitizeAttachment)
    .filter((attachment): attachment is ReportAttachment => attachment !== null);

  const sanitizeStep = (value: unknown, depth = 0): ReportStep | null => {
    if (!isRecord(value) || depth > MAX_SANITIZED_TREE_DEPTH || typeof value.id !== 'string' || !value.id) return null;
    const steps = boundedArray(value.steps)
      .map((step) => sanitizeStep(step, depth + 1))
      .filter((step): step is ReportStep => step !== null);
    return {
      id: text(value.id, 256),
      name: text(value.name, 1_000),
      status: safeOutcome(value.status),
      start: safeInteger(value.start),
      stop: safeInteger(value.stop),
      durationMs: safeInteger(value.durationMs),
      ...(value.message == null ? {} : { message: text(value.message, 20_000) }),
      ...(value.trace == null ? {} : { trace: text(value.trace, 60_000) }),
      parameters: parameters(value.parameters),
      attachments: attachments(value.attachments),
      steps,
    };
  };
  const steps = (items: unknown): ReportStep[] => boundedArray(items)
    .map((step) => sanitizeStep(step))
    .filter((step): step is ReportStep => step !== null);

  const sanitizeFixture = (value: unknown): ReportFixture | null => {
    if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
    return {
      id: text(value.id, 256),
      name: text(value.name, 512),
      before: steps(value.before),
      after: steps(value.after),
    };
  };
  const fixtures = (items: unknown): ReportFixture[] => boundedArray(items)
    .map(sanitizeFixture)
    .filter((fixture): fixture is ReportFixture => fixture !== null);

  const sanitizeAttempt = (value: unknown): ReportScenarioAttempt | null => {
    if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
    const mapping = value.mapping === 'matched' || value.mapping === 'ambiguous' ? value.mapping : 'unmatched';
    return {
      id: text(value.id, 256),
      name: text(value.name, 512),
      fullName: nullableText(value.fullName, 4_000),
      uuid: nullableText(value.uuid, 256),
      historyId: nullableText(value.historyId, 256),
      bundle: text(value.bundle, 512),
      status: safeOutcome(value.status),
      durationMs: safeInteger(value.durationMs),
      start: safeInteger(value.start),
      stop: safeInteger(value.stop),
      suite: boundedArray(value.suite).filter((item): item is string => typeof item === 'string').map((item) => item.slice(0, 2_000)),
      tags: boundedArray(value.tags).filter((item): item is string => typeof item === 'string').map((item) => item.slice(0, 2_000)),
      parameters: parameters(value.parameters),
      mapping,
      testCaseId: typeof value.testCaseId === 'number' && Number.isSafeInteger(value.testCaseId) && value.testCaseId > 0
        ? value.testCaseId : null,
      tcRefId: nullableText(value.tcRefId, 256),
      attemptCount: typeof value.attemptCount === 'number' && Number.isSafeInteger(value.attemptCount) && value.attemptCount > 0
        ? Math.min(value.attemptCount, MAX_SANITIZED_ARRAY_ITEMS) : 1,
      flaky: value.flaky === true,
      muted: value.muted === true,
      ...(value.message === undefined ? {} : { message: nullableText(value.message, 20_000) }),
      ...(value.trace === undefined ? {} : { trace: nullableText(value.trace, 60_000) }),
      ...(value.steps === undefined ? {} : { steps: steps(value.steps) }),
      ...(value.fixtures === undefined ? {} : { fixtures: fixtures(value.fixtures) }),
      ...(value.attachments === undefined ? {} : { attachments: attachments(value.attachments) }),
    };
  };
  const safeLinks = (detail.links ?? []).filter((link) => {
    if (!link.url) return false;
    try {
      return ['http:', 'https:', 'mailto:'].includes(new URL(link.url).protocol);
    } catch { return false; }
  }).map((link) => ({ ...link, name: String(link.name ?? '').slice(0, 512) }));
  let description = detail.description;
  if (description && /<(?:html|body|div|p|h[1-6]|ul|ol|table|script|style)\b/i.test(description)) {
    description = description.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
      .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return {
    ...detail,
    name: String(detail.name ?? '').slice(0, 512),
    fullName: detail.fullName == null ? null : String(detail.fullName).slice(0, 4000),
    description: description == null ? null : String(description).slice(0, 20_000),
    links: safeLinks,
    message: detail.message == null ? null : String(detail.message).slice(0, 20_000),
    trace: detail.trace == null ? null : String(detail.trace).slice(0, 60_000),
    parameters: parameters(detail.parameters),
    steps: steps(detail.steps),
    fixtures: fixtures(detail.fixtures),
    attempts: boundedArray(detail.attempts)
      .map(sanitizeAttempt)
      .filter((attempt): attempt is ReportScenarioAttempt => attempt !== null),
    attachments: attachments(detail.attachments),
    diagnostics: [...new Set((detail.diagnostics ?? []).slice(0, 100)
      .map((diagnostic) => diagnostic === 'carried_over_evidence' ? diagnostic : 'report_detail_sanitized'))],
  };
}
