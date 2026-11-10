import { Inject, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  requiredDeleteConfirmation,
  type TestCaseDeleteImpact,
  type TestCaseDeleteImpactCase,
} from '@testsaurus/shared';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { TestCaseTrashParticipants } from '../../public/test-case-trash-participants';
import { TestCase } from '../test-case.entity';
import { TrashSelection } from './trash-selection';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** What deleting a selection would affect, and which typed confirmation it requires. */
@Injectable()
export class TestCaseTrashImpact {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly participants: TestCaseTrashParticipants,
    private readonly selection: TrashSelection,
  ) {}

  async getImpact(
    projectId: number,
    ids: number[],
    folderIds: number[] = [],
    em: EntityManager = this.dataSource.manager,
  ): Promise<TestCaseDeleteImpact> {
    const { caseIds } = await this.selection.expand(em, projectId, ids, folderIds);
    const cases = await this.selection.loadLiveCases(em, projectId, caseIds);
    return this.describe(em, projectId, cases);
  }

  /** Impact of already loaded live cases; the trash transaction calls this so the check shares its snapshot. */
  async describe(em: EntityManager, projectId: number, cases: TestCase[]): Promise<TestCaseDeleteImpact> {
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

    const references = await this.participants.executionParticipant.referencedCases(this.transactions.current(), projectId, ids);
    const runsByCase = new Map<number, Map<number, TestCaseDeleteImpactCase['runs'][number]>>();
    for (const { testCaseId, run } of references) {
      const runs = runsByCase.get(testCaseId) ?? new Map();
      runs.set(run.id, run);
      runsByCase.set(testCaseId, runs);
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
}
