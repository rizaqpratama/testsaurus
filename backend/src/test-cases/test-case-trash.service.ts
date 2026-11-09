import { ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { DataSource, EntityManager, In } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  TEST_CASE_TRASH_RETENTION_DAYS,
  isDeleteConfirmed,
  requiredDeleteConfirmation,
  type ExecutionLayout,
  type TestCaseDeleteImpact,
  type TestCaseDeleteImpactCase,
  type TestCaseRestoreResult,
  type TestCaseTrashRemoval as TrashRemovalView,
  type TrashedTestCase,
} from '@testsaurus/shared';
import { TestCase } from './test-case.entity';
import { TestCaseTrashRemoval } from './test-case-trash-removal.entity';
import { Folder } from '../folders/folder.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunConfiguredTestCase } from '../test-runs/test-run-configured-test-case.entity';
import { TestRunAutomationConfig, type StoredOutlineSelection } from '../test-runs/test-run-automation-config.entity';
import { AuditActor, AuditLogService } from '../audit-log/audit-log.service';
import { expandScenarioOutline } from '../common/gherkin.utils';

const DAY_MS = 86_400_000;

interface StoredFolderPath {
  suiteId: number;
  names: string[];
}

export interface TrashListQuery {
  q?: string;
  page?: number;
  limit?: number;
}

function parseFolderPath(raw: string | null): StoredFolderPath | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredFolderPath;
    return Array.isArray(parsed?.names) && typeof parsed.suiteId === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class TestCaseTrashService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  // ── impact ────────────────────────────────────────────────────────────────

  async getImpact(
    projectId: number,
    ids: number[],
    folderIds: number[] = [],
    em: EntityManager = this.dataSource.manager,
  ): Promise<TestCaseDeleteImpact> {
    const { caseIds } = await this.expandSelection(em, projectId, ids, folderIds);
    const cases = await this.loadLiveCases(em, projectId, caseIds);
    const referenced = await this.collectReferenced(em, projectId, cases);
    const required = requiredDeleteConfirmation(cases.length, referenced);
    return {
      selectedCount: cases.length,
      referenced,
      confirmationRequired: required?.value ?? null,
      confirmationKind: required?.kind ?? null,
    };
  }

  private async collectReferenced(em: EntityManager, projectId: number, cases: TestCase[]): Promise<TestCaseDeleteImpactCase[]> {
    if (!cases.length) return [];
    const ids = cases.map((c) => c.id);

    const itemRuns: { testCaseId: number; id: number; name: string; status: string; executionMode: 'manual' | 'automated' }[] =
      await em.query(
        `SELECT DISTINCT item."testCaseId", run.id, run.name, run.status, run."executionMode"
         FROM test_run_items item JOIN test_runs run ON run.id = item."testRunId"
         WHERE item."testCaseId" = ANY($1::int[]) AND run."projectId" = $2
         ORDER BY run.id`,
        [ids, projectId],
      );
    const configured: { testCaseId: number; id: number; name: string; status: string; executionMode: 'manual' | 'automated' }[] =
      await em.query(
        `SELECT cfg."testCaseId", run.id, run.name, run.status, run."executionMode"
         FROM test_run_configured_test_cases cfg JOIN test_runs run ON run.id = cfg."testRunId"
         WHERE cfg."testCaseId" = ANY($1::int[]) AND run."projectId" = $2`,
        [ids, projectId],
      );
    const futureKeys = new Set(configured.map((row) => `${row.testCaseId}:${row.id}`));

    const runsByCase = new Map<number, Map<number, TestCaseDeleteImpactCase['runs'][number]>>();
    for (const row of [...itemRuns, ...configured]) {
      const runs = runsByCase.get(row.testCaseId) ?? new Map();
      runs.set(row.id, {
        id: row.id,
        name: row.name,
        status: row.status,
        executionMode: row.executionMode,
        inFutureScope: futureKeys.has(`${row.testCaseId}:${row.id}`),
      });
      runsByCase.set(row.testCaseId, runs);
    }

    const result: TestCaseDeleteImpactCase[] = [];
    for (const testCase of cases) {
      const usedByCases = testCase.isEmbedded ? await this.findCallers(em, projectId, testCase, ids) : [];
      const runs = [...(runsByCase.get(testCase.id)?.values() ?? [])];
      if (!runs.length && !usedByCases.length) continue;
      result.push({ id: testCase.id, refId: testCase.refId, title: testCase.title, runs, usedByCases });
    }
    return result;
  }

  /** Live cases that invoke an embedded scenario with `call("title")`. */
  private async findCallers(em: EntityManager, projectId: number, embedded: TestCase, excludeIds: number[]) {
    const pattern = `call\\s*\\(\\s*"${escapeRegex(embedded.title)}"`;
    return em.query(
      `SELECT id, "refId", title FROM test_cases
       WHERE "projectId" = $1 AND "deletedAt" IS NULL AND id <> ALL($2::int[]) AND content ~* $3
       ORDER BY id LIMIT 50`,
      [projectId, excludeIds, pattern],
    ) as Promise<{ id: number; refId: string; title: string }[]>;
  }

  /**
   * Cases a selection of cases and folders covers: the folders' whole subtrees
   * plus the explicit ids, de-duplicated.
   */
  private async expandSelection(em: EntityManager, projectId: number, ids: number[], folderIds: number[]) {
    const roots = [...new Set(folderIds)];
    let subtreeFolderIds: number[] = [];
    if (roots.length) {
      const rows: { id: number }[] = await em.query(
        `WITH RECURSIVE sub AS (
           SELECT id FROM folders WHERE id = ANY($1::int[]) AND "projectId" = $2
           UNION
           SELECT f.id FROM folders f JOIN sub ON f."parentId" = sub.id WHERE f."projectId" = $2
         ) SELECT id FROM sub`,
        [roots, projectId],
      );
      subtreeFolderIds = rows.map((row) => row.id);
      const found = new Set(subtreeFolderIds);
      const missing = roots.filter((id) => !found.has(id));
      if (missing.length) throw new NotFoundException(`Folders not found: ${missing.join(', ')}`);
    }
    const inFolders = subtreeFolderIds.length
      ? await em.find(TestCase, { where: { projectId, folderId: In(subtreeFolderIds) }, select: ['id'] })
      : [];
    const caseIds = [...new Set([...ids, ...inFolders.map((testCase) => testCase.id)])];
    return { caseIds, subtreeFolderIds };
  }

  private async loadLiveCases(em: EntityManager, projectId: number, ids: number[]): Promise<TestCase[]> {
    if (!ids.length) return [];
    const cases = await em.find(TestCase, { where: { id: In(ids), projectId } });
    const found = new Set(cases.map((c) => c.id));
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length) throw new NotFoundException(`Test cases not found: ${missing.join(', ')}`);
    return cases;
  }

  // ── trash ─────────────────────────────────────────────────────────────────

  /**
   * Moves cases to Trash. When any selected case is referenced by a run (or is
   * an embedded scenario other cases call) the caller must echo `confirm` — the
   * refId for a single case, the count of referenced cases otherwise. The check
   * runs inside the same transaction as the write so a case added to a run after
   * the dialog opened cannot slip through.
   */
  async trash(
    projectId: number,
    ids: number[],
    actor: AuditActor,
    confirm?: string,
    folderIds: number[] = [],
  ): Promise<{ trashBatchId: string; count: number }> {
    const trashBatchId = randomUUID();
    const touchedSuites = new Set<number>();
    const trashedCases: TestCase[] = [];
    const deletedFolders: { id: number; name: string }[] = [];

    await this.dataSource.transaction(async (em) => {
      const { caseIds: unique, subtreeFolderIds } = await this.expandSelection(em, projectId, ids, folderIds);
      const cases = await this.loadLiveCases(em, projectId, unique);
      const referenced = await this.collectReferenced(em, projectId, cases);
      const required = requiredDeleteConfirmation(cases.length, referenced);
      if (!isDeleteConfirmed(required?.value ?? null, confirm)) {
        throw new ConflictException({
          code: 'DELETE_CONFIRMATION_REQUIRED',
          message: 'These test cases are used by test runs. Type the confirmation value to delete them.',
          impact: {
            selectedCount: cases.length,
            referenced,
            confirmationRequired: required?.value ?? null,
            confirmationKind: required?.kind ?? null,
          } satisfies TestCaseDeleteImpact,
        });
      }

      // One UPDATE per distinct folder, not per case: every case in a folder
      // shares the same stored path, so a folder of thousands is a handful of queries.
      const now = new Date();
      const paths = await this.captureFolderPaths(em, projectId, cases.map((testCase) => testCase.folderId));
      const idsByFolder = new Map<number | null, number[]>();
      for (const testCase of cases) {
        const group = idsByFolder.get(testCase.folderId) ?? [];
        group.push(testCase.id);
        idsByFolder.set(testCase.folderId, group);
      }
      for (const [folderId, groupIds] of idsByFolder) {
        const folderPath = folderId == null ? null : paths.get(folderId) ?? null;
        if (folderPath) touchedSuites.add(folderPath.suiteId);
        await em.update(TestCase, { id: In(groupIds) }, {
          deletedAt: now,
          deletedById: actor.id,
          trashBatchId,
          deletedFolderPath: folderPath ? JSON.stringify(folderPath) : null,
        });
      }

      if (unique.length) {
        await this.removeFromFutureScope(em, projectId, unique, trashBatchId);
        await em.update(TestRunItem, { testCaseId: In(unique) }, { sourceDeletedAt: now });
      }
      trashedCases.push(...cases);

      // Folders go last: the cases above already carry their folder path and the
      // folderId FK is SET NULL, so removing the folders cannot touch them.
      if (subtreeFolderIds.length) {
        const folders = await em.find(Folder, { where: { id: In(subtreeFolderIds), projectId } });
        for (const folder of folders) {
          touchedSuites.add(folder.testSuiteId);
          deletedFolders.push({ id: folder.id, name: folder.name });
        }
        await em.delete(Folder, { id: In(subtreeFolderIds), projectId });
      }
    });

    await this.afterMutation(projectId, touchedSuites);
    for (const folder of deletedFolders) {
      this.auditLog?.log('Folder', folder.id, projectId, 'deleted', actor, { before: { name: folder.name }, trashBatchId });
    }
    for (const testCase of trashedCases) {
      this.auditLog?.log('TestCase', testCase.id, projectId, 'trashed', actor, { trashBatchId, refId: testCase.refId, title: testCase.title });
    }
    return { trashBatchId, count: trashedCases.length };
  }

  /** Breadcrumb for each given folder, from one read of the project's folders. */
  private async captureFolderPaths(
    em: EntityManager,
    projectId: number,
    folderIds: (number | null)[],
  ): Promise<Map<number, StoredFolderPath>> {
    const wanted = [...new Set(folderIds.filter((id): id is number => id != null))];
    const result = new Map<number, StoredFolderPath>();
    if (!wanted.length) return result;
    const folders = await em.find(Folder, { where: { projectId }, select: ['id', 'name', 'parentId', 'testSuiteId'] });
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    for (const folderId of wanted) {
      const names: string[] = [];
      let suiteId: number | null = null;
      let cursor: number | null = folderId;
      for (let depth = 0; cursor != null && depth < 64; depth++) {
        const folder = byId.get(cursor);
        if (!folder) break;
        names.unshift(folder.name);
        suiteId ??= folder.testSuiteId;
        cursor = folder.parentId ?? null;
      }
      if (suiteId != null) result.set(folderId, { suiteId, names });
    }
    return result;
  }

  /**
   * Takes the cases out of every run's next-execution scope and records what was
   * removed. Existing executions are untouched: they own their own items.
   */
  private async removeFromFutureScope(em: EntityManager, projectId: number, caseIds: number[], trashBatchId: string): Promise<void> {
    const configured = await em.find(TestRunConfiguredTestCase, { where: { testCaseId: In(caseIds) } });
    const removals: Partial<TestCaseTrashRemoval>[] = configured.map((row) => ({
      projectId, testCaseId: row.testCaseId, trashBatchId, kind: 'configured', testRunId: row.testRunId, payload: {},
    }));
    if (configured.length) await em.delete(TestRunConfiguredTestCase, { testCaseId: In(caseIds) });

    const runIds = [...new Set(configured.map((row) => row.testRunId))];
    if (runIds.length) {
      const configs = await em.find(TestRunAutomationConfig, { where: { testRunId: In(runIds) }, lock: { mode: 'pessimistic_write' } });
      const targets = new Set(caseIds);
      for (const config of configs) {
        let changed = false;
        const selections: StoredOutlineSelection[] = [];
        for (const selection of config.outlineSelections ?? []) {
          if (targets.has(selection.testCaseId)) {
            removals.push({
              projectId, testCaseId: selection.testCaseId, trashBatchId, kind: 'outline_selection',
              testRunId: config.testRunId, payload: { rowIndexes: selection.rowIndexes },
            });
            changed = true;
          } else {
            selections.push(selection);
          }
        }
        let layout: ExecutionLayout | null = config.executionLayout;
        if (layout) {
          layout = {
            ...layout,
            jobs: layout.jobs.map((job) => {
              const kept = job.assignments.filter((assignment) => {
                if (!targets.has(assignment.testCaseId)) return true;
                removals.push({
                  projectId, testCaseId: assignment.testCaseId, trashBatchId, kind: 'layout_assignment',
                  testRunId: config.testRunId,
                  payload: { jobId: job.id ?? null, jobName: job.name, rowIndexes: assignment.rowIndexes ?? [] },
                });
                changed = true;
                return false;
              });
              return kept.length === job.assignments.length ? job : { ...job, assignments: kept };
            }),
          };
        }
        if (changed) {
          await em.update(TestRunAutomationConfig, { testRunId: config.testRunId }, {
            outlineSelections: selections,
            executionLayout: layout,
            version: config.version + 1,
          });
        }
      }
    }
    if (removals.length) await em.insert(TestCaseTrashRemoval, removals as TestCaseTrashRemoval[]);
  }

  // ── list ──────────────────────────────────────────────────────────────────

  async list(projectId: number, query: TrashListQuery): Promise<{ items: TrashedTestCase[]; total: number }> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const qb = this.dataSource
      .getRepository(TestCase)
      .createQueryBuilder('tc')
      .withDeleted()
      .where('tc.projectId = :projectId AND tc.deletedAt IS NOT NULL', { projectId });
    const q = query.q?.trim();
    if (q) qb.andWhere('(tc.title ILIKE :q OR tc.refId ILIKE :q)', { q: `%${q.replace(/[%_\\]/g, '\\$&')}%` });
    const [rows, total] = await qb.orderBy('tc.deletedAt', 'DESC').addOrderBy('tc.id', 'DESC').skip((page - 1) * limit).take(limit).getManyAndCount();
    const now = Date.now();
    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        refId: row.refId,
        title: row.title,
        folderPath: parseFolderPath(row.deletedFolderPath)?.names ?? [],
        deletedAt: row.deletedAt as Date,
        deletedById: row.deletedById,
        trashBatchId: row.trashBatchId,
        isEmbedded: row.isEmbedded,
        daysRemaining: Math.max(0, Math.ceil(((row.deletedAt as Date).getTime() + TEST_CASE_TRASH_RETENTION_DAYS * DAY_MS - now) / DAY_MS)),
      })),
    };
  }

  // ── restore ───────────────────────────────────────────────────────────────

  async restore(
    projectId: number,
    target: { ids?: number[]; batchId?: string },
    actor: AuditActor,
  ): Promise<TestCaseRestoreResult> {
    const result: TestCaseRestoreResult = { restored: [], pendingScope: [] };
    const touchedSuites = new Set<number>();

    await this.dataSource.transaction(async (em) => {
      const where = target.batchId
        ? { projectId, trashBatchId: target.batchId }
        : { projectId, id: In(target.ids ?? []) };
      const trashed = (await em.find(TestCase, { where, withDeleted: true })).filter((c) => c.deletedAt != null);
      if (!trashed.length) throw new NotFoundException('No matching test cases in Trash');

      // Cases deleted from the same folder share one stored location, so resolve
      // (and possibly rebuild) it once per group and update the group in one query.
      const groups = new Map<string, TestCase[]>();
      for (const testCase of trashed) {
        const key = `${testCase.folderId ?? ''}|${testCase.deletedFolderPath ?? ''}`;
        groups.set(key, [...(groups.get(key) ?? []), testCase]);
      }
      for (const group of groups.values()) {
        const { folderId, folderResult } = await this.resolveRestoreFolder(em, projectId, group[0]);
        if (folderId != null) {
          const folder = await em.findOne(Folder, { where: { id: folderId } });
          if (folder) touchedSuites.add(folder.testSuiteId);
        }
        await em.update(
          TestCase,
          { id: In(group.map((testCase) => testCase.id)) },
          { deletedAt: null, deletedById: null, deletedFolderPath: null, trashBatchId: null, folderId },
        );
        for (const testCase of group) {
          result.restored.push({ id: testCase.id, refId: testCase.refId, title: testCase.title, folderResult });
        }
      }
      const ids = trashed.map((c) => c.id);
      await em.update(TestRunItem, { testCaseId: In(ids) }, { sourceDeletedAt: null });
      result.pendingScope = await this.loadRemovals(em, ids);
    });

    await this.afterMutation(projectId, touchedSuites);
    for (const restored of result.restored) {
      this.auditLog?.log('TestCase', restored.id, projectId, 'restored', actor, { refId: restored.refId, folderResult: restored.folderResult });
    }
    return result;
  }

  private async resolveRestoreFolder(
    em: EntityManager,
    projectId: number,
    testCase: TestCase,
  ): Promise<{ folderId: number | null; folderResult: 'original' | 'recreated' | 'root' }> {
    if (testCase.folderId != null && (await em.exists(Folder, { where: { id: testCase.folderId, projectId } }))) {
      return { folderId: testCase.folderId, folderResult: 'original' };
    }
    const stored = parseFolderPath(testCase.deletedFolderPath);
    if (!stored || !stored.names.length) return { folderId: null, folderResult: 'root' };
    const [suite] = await em.query('SELECT id FROM test_suites WHERE id = $1 AND "projectId" = $2', [stored.suiteId, projectId]);
    if (!suite) return { folderId: null, folderResult: 'root' };

    let parentId: number | null = null;
    for (const name of stored.names) {
      const existing: Folder | null = await em
        .createQueryBuilder(Folder, 'f')
        .where('f.projectId = :projectId AND f.testSuiteId = :suiteId AND f.name = :name', { projectId, suiteId: stored.suiteId, name })
        .andWhere(parentId == null ? 'f.parentId IS NULL' : 'f.parentId = :parentId', { parentId })
        .getOne();
      if (existing) {
        parentId = existing.id;
        continue;
      }
      const [{ next }] = await em.query(
        'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM folders WHERE "testSuiteId" = $1 AND "parentId" IS NOT DISTINCT FROM $2',
        [stored.suiteId, parentId],
      );
      const created: Folder = await em.save(Folder, em.create(Folder, { name, projectId, testSuiteId: stored.suiteId, parentId: parentId as number, position: Number(next) }));
      parentId = created.id;
    }
    return { folderId: parentId, folderResult: 'recreated' };
  }

  // ── scope review ──────────────────────────────────────────────────────────

  async pendingScope(projectId: number, caseIds: number[]): Promise<TrashRemovalView[]> {
    const live = await this.dataSource.getRepository(TestCase).find({ where: { id: In(caseIds), projectId }, select: ['id'] });
    return this.loadRemovals(this.dataSource.manager, live.map((c) => c.id));
  }

  private async loadRemovals(em: EntityManager, caseIds: number[]): Promise<TrashRemovalView[]> {
    if (!caseIds.length) return [];
    const rows = await em.find(TestCaseTrashRemoval, { where: { testCaseId: In(caseIds) }, order: { id: 'ASC' } });
    const runIds = [...new Set(rows.map((r) => r.testRunId).filter((id): id is number => id != null))];
    const runs = runIds.length ? await em.find(TestRun, { where: { id: In(runIds) }, select: ['id', 'name'] }) : [];
    const names = new Map(runs.map((run) => [run.id, run.name]));
    return rows
      .filter((row) => row.testRunId == null || names.has(row.testRunId))
      .map((row) => ({
        id: row.id,
        testCaseId: row.testCaseId,
        trashBatchId: row.trashBatchId,
        kind: row.kind,
        testRunId: row.testRunId,
        testRunName: row.testRunId != null ? names.get(row.testRunId) ?? null : null,
        jobName: (row.payload?.jobName as string | undefined) ?? null,
      }));
  }

  /**
   * Re-applies reviewed removals (or discards them with `apply: false`). Each
   * applied run bumps its configuration version so a stale editor still conflicts.
   *
   * Re-adding goes through the same rules as saving run settings: the case must be
   * a live, non-embedded case of the run's suite, job assignments need the case in
   * the run's next build, and outline rows must still exist. Anything that no
   * longer fits is skipped and reported — it is never half-applied. Every reviewed
   * row is consumed either way, so the banner does not keep asking.
   */
  async resolveScope(
    projectId: number,
    removalIds: number[],
    apply: boolean,
    actor: AuditActor,
  ): Promise<{ applied: number; skipped: { id: number; reason: string }[] }> {
    let applied = 0;
    const skipped: { id: number; reason: string }[] = [];
    await this.dataSource.transaction(async (em) => {
      const removals = await em.find(TestCaseTrashRemoval, { where: { id: In(removalIds), projectId }, order: { id: 'ASC' } });
      if (apply && removals.length) {
        const caseIds = [...new Set(removals.map((r) => r.testCaseId))];
        const runIds = [...new Set(removals.map((r) => r.testRunId).filter((id): id is number => id != null))];
        const cases = new Map(
          (await em.find(TestCase, { where: { id: In(caseIds), projectId }, relations: ['folder'] })).map((c) => [c.id, c]),
        );
        const runs = new Map((await em.find(TestRun, { where: { id: In(runIds), projectId } })).map((run) => [run.id, run]));
        const configs = new Map(
          (await em.find(TestRunAutomationConfig, { where: { testRunId: In(runIds) }, lock: { mode: 'pessimistic_write' } }))
            .map((config) => [config.testRunId, config]),
        );
        const configured = new Map<number, Set<number>>();
        for (const row of await em.find(TestRunConfiguredTestCase, { where: { testRunId: In(runIds) } })) {
          configured.set(row.testRunId, (configured.get(row.testRunId) ?? new Set()).add(row.testCaseId));
        }
        const touchedConfigs = new Set<number>();
        const skip = (removal: TestCaseTrashRemoval, reason: string) => skipped.push({ id: removal.id, reason });

        for (const removal of removals) {
          const testCase = cases.get(removal.testCaseId);
          const run = removal.testRunId != null ? runs.get(removal.testRunId) : undefined;
          if (!testCase) { skip(removal, 'The test case is not restored.'); continue; }
          if (!run) { skip(removal, 'The test run no longer exists.'); continue; }

          if (removal.kind === 'configured') {
            if (testCase.isEmbedded || testCase.folder?.testSuiteId !== run.testSuiteId) {
              skip(removal, 'The test case is no longer in this run\'s test suite (its folder may have been deleted).');
              continue;
            }
            await em.query(
              'INSERT INTO test_run_configured_test_cases ("testRunId", "testCaseId") VALUES ($1, $2) ON CONFLICT DO NOTHING',
              [run.id, testCase.id],
            );
            configured.set(run.id, (configured.get(run.id) ?? new Set()).add(testCase.id));
            applied++;
            continue;
          }

          // Selections and job assignments only make sense for a case that is in the next build.
          if (!configured.get(run.id)?.has(testCase.id)) {
            skip(removal, 'Add the test case back to the next build first.');
            continue;
          }
          const config = configs.get(run.id);
          if (!config) { skip(removal, 'The run has no automation configuration.'); continue; }
          const rowIndexes = (removal.payload.rowIndexes as number[] | undefined) ?? [];

          if (removal.kind === 'outline_selection') {
            const rowCount = expandScenarioOutline(testCase.content ?? '')?.rows.length ?? 0;
            if (!rowCount || rowIndexes.some((index) => index >= rowCount)) {
              skip(removal, 'The scenario outline no longer has those example rows.');
              continue;
            }
            config.outlineSelections = [
              ...(config.outlineSelections ?? []).filter((selection) => selection.testCaseId !== testCase.id),
              { testCaseId: testCase.id, rowIndexes },
            ];
          } else {
            const jobId = removal.payload.jobId as string | null;
            const jobName = removal.payload.jobName as string;
            const job = config.executionLayout?.jobs.find((j) => (jobId ? j.id === jobId : j.name === jobName));
            if (!job) { skip(removal, `The job "${jobName}" no longer exists.`); continue; }
            if (!job.assignments.some((a) => a.testCaseId === testCase.id)) {
              job.assignments.push({ testCaseId: testCase.id, ...(rowIndexes.length ? { rowIndexes } : {}) });
            }
          }
          touchedConfigs.add(run.id);
          applied++;
        }

        // One write and one version bump per run, however many rows changed in it.
        for (const runId of touchedConfigs) {
          const config = configs.get(runId)!;
          await em.update(TestRunAutomationConfig, { testRunId: runId }, {
            outlineSelections: config.outlineSelections,
            executionLayout: config.executionLayout,
            version: config.version + 1,
          });
        }
      }
      if (removals.length) await em.delete(TestCaseTrashRemoval, { id: In(removals.map((r) => r.id)) });
    });
    if (applied) this.auditLog?.log('TestCase', 0, projectId, 'updated', actor, { scopeRestored: applied });
    return { applied, skipped };
  }

  // ── purge ─────────────────────────────────────────────────────────────────

  async purge(projectId: number, ids: number[], actor: AuditActor): Promise<{ count: number }> {
    const unique = [...new Set(ids)];
    let purged: TestCase[] = [];
    await this.dataSource.transaction(async (em) => {
      purged = (await em.find(TestCase, { where: { projectId, id: In(unique) }, withDeleted: true })).filter((c) => c.deletedAt != null);
      if (purged.length !== unique.length) {
        throw new NotFoundException('Only test cases in Trash can be permanently deleted');
      }
      await this.hardDelete(em, purged.map((c) => c.id));
    });
    for (const testCase of purged) {
      this.auditLog?.log('TestCase', testCase.id, projectId, 'purged', actor, { refId: testCase.refId, title: testCase.title });
    }
    await this.afterMutation(projectId, new Set());
    return { count: purged.length };
  }

  /** Daily retention sweep. Returns how many cases were permanently removed. */
  async purgeExpired(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - TEST_CASE_TRASH_RETENTION_DAYS * DAY_MS);
    const expired = await this.dataSource
      .getRepository(TestCase)
      .createQueryBuilder('tc')
      .withDeleted()
      .select(['tc.id', 'tc.projectId', 'tc.refId'])
      .where('tc.deletedAt IS NOT NULL AND tc.deletedAt < :cutoff', { cutoff })
      .getMany();
    if (!expired.length) return 0;
    await this.dataSource.transaction((em) => this.hardDelete(em, expired.map((c) => c.id)));
    const projects = new Set(expired.map((c) => c.projectId));
    for (const projectId of projects) await this.afterMutation(projectId, new Set());
    for (const testCase of expired) {
      this.auditLog?.log('TestCase', testCase.id, testCase.projectId, 'purged', { id: null, sub: null }, { refId: testCase.refId, reason: 'retention-expired' });
    }
    return expired.length;
  }

  /**
   * Run items keep their snapshot and results: the FK is SET NULL, and
   * `sourceDeletedAt` is stamped first so they read as "purged", not "live".
   */
  private async hardDelete(em: EntityManager, ids: number[]): Promise<void> {
    if (!ids.length) return;
    await em.query(
      'UPDATE test_run_items SET "sourceDeletedAt" = COALESCE("sourceDeletedAt", now()) WHERE "testCaseId" = ANY($1::int[])',
      [ids],
    );
    await em.delete(TestCase, { id: In(ids) });
  }

  // ── shared ────────────────────────────────────────────────────────────────

  private async afterMutation(projectId: number, suiteIds: Set<number>): Promise<void> {
    await Promise.all([
      this.cache.del(`steps:${projectId}`),
      this.cache.del(`metadata-keys:${projectId}`),
      this.cache.set(`tc:gen:${projectId}`, Date.now(), 3_600_000),
      this.cache.del(`tree:${projectId}`),
      ...[...suiteIds].map((suiteId) => this.cache.del(`tree:${projectId}:${suiteId}`)),
    ]);
  }
}
