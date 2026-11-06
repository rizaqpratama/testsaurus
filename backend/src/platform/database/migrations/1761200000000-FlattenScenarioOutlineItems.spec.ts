import { describe, expect, it, vi } from 'vitest';
import type { QueryRunner } from 'typeorm';
import { FlattenScenarioOutlineItems1761200000000 } from './1761200000000-FlattenScenarioOutlineItems';

describe('FlattenScenarioOutlineItems1761200000000', () => {
  it('preserves a malformed legacy outline and continues the migration', async () => {
    const malformedItem = {
      id: 41,
      testRunId: 7,
      testRunExecutionId: 9,
      testCaseId: 12,
      testRunSnapshotId: 15,
      snapshotTitle: 'Search by country',
      snapshotSteps: {
        rawContent: [
          'Scenario Outline: Search in <country_code>',
          'Given the country is <country_code>',
          'Examples:',
          '| country |',
          '| Indonesia |',
        ].join('\n'),
      },
      snapshotTags: [],
      snapshotFolderId: 3,
      executionStatus: 'not_executed',
      assignedTo: null,
      notes: null,
      stepStatuses: null,
      outlineExecutionStatuses: null,
      jiraTicketId: null,
      jiraCommentId: null,
      jiraPostedAt: null,
      duration: null,
      errorLog: null,
      errorStack: null,
      retryCount: 0,
      attachments: null,
    };
    const query = vi.fn(async (sql: string) => (
      sql.includes('SELECT * FROM "test_run_items"') ? [malformedItem] : []
    ));
    const queryRunner = { query } as unknown as QueryRunner;

    await expect(new FlattenScenarioOutlineItems1761200000000().up(queryRunner)).resolves.toBeUndefined();

    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO "test_run_items"'))).toBe(false);
    expect(query).toHaveBeenCalledWith('ALTER TABLE "test_run_items" DROP COLUMN "outlineExecutionStatuses"');
  });

  it('does not hide unexpected migration errors', async () => {
    const unexpected = new Error('database read failed');
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('SELECT * FROM "test_run_items"')) throw unexpected;
      return [];
    });
    const queryRunner = { query } as unknown as QueryRunner;

    await expect(new FlattenScenarioOutlineItems1761200000000().up(queryRunner)).rejects.toBe(unexpected);
  });
});
