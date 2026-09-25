import {
  collectExecutionRefs,
  computeCounts,
  computeErrorRate,
  computeHealthRows,
  computeTrend,
  deriveHealthState,
  type AutomationDashboardResultRow,
} from './automation-dashboard.aggregator';

function row(
  overrides: Partial<AutomationDashboardResultRow> & Pick<AutomationDashboardResultRow, 'status' | 'testCaseId'>,
): AutomationDashboardResultRow {
  return {
    title: 'Login works',
    tcRefId: 'TC-1',
    executionId: 1,
    executionIndex: 1,
    finishedAt: new Date('2026-09-01T12:00:00.000Z'),
    branch: 'main',
    testRunId: 10,
    testRunName: 'Nightly',
    testSuiteId: 5,
    errorLog: null,
    ...overrides,
  };
}

describe('automation-dashboard.aggregator', () => {
  describe('computeErrorRate()', () => {
    it('excludes skipped from the denominator', () => {
      const rate = computeErrorRate({ passed: 8, failed: 1, skipped: 5, error: 1 });
      expect(rate).toBe(20);
    });

    it('returns null when there are no rate statuses', () => {
      expect(computeErrorRate({ passed: 0, failed: 0, skipped: 3, error: 0 })).toBeNull();
    });
  });

  describe('deriveHealthState()', () => {
    it('marks skipped-only cases as unknown', () => {
      expect(deriveHealthState(0, 0)).toBe('unknown');
    });

    it('marks mixed pass and fail as flaky even when the latest result failed', () => {
      expect(deriveHealthState(1, 1)).toBe('flaky');
    });
  });

  describe('computeHealthRows()', () => {
    it('pools outline example rows into one test case', () => {
      const rows = computeHealthRows([
        row({ testCaseId: 42, status: 'passed', tcRefId: 'TC-42-1', executionId: 1 }),
        row({ testCaseId: 42, status: 'failed', tcRefId: 'TC-42-2', executionId: 1 }),
      ], null, 'health');

      expect(rows).toHaveLength(1);
      expect(rows[0].health).toBe('flaky');
      expect(rows[0].counts.passed).toBe(1);
      expect(rows[0].counts.failed).toBe(1);
    });

    it('sorts failing cases ahead of healthy cases by default', () => {
      const rows = computeHealthRows([
        row({ testCaseId: 1, status: 'passed' }),
        row({ testCaseId: 2, status: 'failed' }),
      ], null, 'health');

      expect(rows.map((entry) => entry.testCaseId)).toEqual([2, 1]);
    });

    it('sorts latest failed or error ahead of flaky cases whose latest result passed', () => {
      const rows = computeHealthRows([
        row({ testCaseId: 1, status: 'passed', finishedAt: new Date('2026-09-05T12:00:00.000Z'), executionId: 2 }),
        row({ testCaseId: 1, status: 'failed', finishedAt: new Date('2026-09-01T12:00:00.000Z'), executionId: 1 }),
        row({ testCaseId: 2, status: 'failed', finishedAt: new Date('2026-09-05T12:00:00.000Z'), executionId: 3 }),
      ], null, 'health');

      expect(rows.map((entry) => entry.testCaseId)).toEqual([2, 1]);
      expect(rows[0].health).toBe('failing');
      expect(rows[1].health).toBe('flaky');
    });

    it('derives latest from scored results and ignores newer skipped rows', () => {
      const rows = computeHealthRows([
        row({ testCaseId: 1, status: 'skipped', finishedAt: new Date('2026-09-10T12:00:00.000Z'), executionId: 3 }),
        row({ testCaseId: 1, status: 'passed', finishedAt: new Date('2026-09-05T12:00:00.000Z'), executionId: 2 }),
      ], null, 'health');

      expect(rows[0].latest?.status).toBe('passed');
    });

    it('uses the newest failed or error row for errorLog', () => {
      const rows = computeHealthRows([
        row({ testCaseId: 1, status: 'passed', finishedAt: new Date('2026-09-10T12:00:00.000Z'), executionId: 3 }),
        row({ testCaseId: 1, status: 'failed', finishedAt: new Date('2026-09-08T12:00:00.000Z'), executionId: 2, errorLog: 'older fail' }),
        row({ testCaseId: 1, status: 'error', finishedAt: new Date('2026-09-05T12:00:00.000Z'), executionId: 1, errorLog: 'newest fail line\nmore' }),
      ], null, 'health');

      expect(rows[0].latest?.status).toBe('passed');
      expect(rows[0].latest?.errorLog).toBe('older fail');
    });

    it('filters rows by title or reference search', () => {
      const rows = computeHealthRows([
        row({ testCaseId: 1, status: 'passed', title: 'Checkout payment', tcRefId: 'TC-100' }),
        row({ testCaseId: 2, status: 'failed', title: 'Login works', tcRefId: 'TC-200' }),
      ], 'checkout', 'health');

      expect(rows).toHaveLength(1);
      expect(rows[0].testCaseId).toBe(1);
    });
  });

  describe('collectExecutionRefs()', () => {
    it('includes executionIndex on each ref', () => {
      expect(collectExecutionRefs([row({ testCaseId: 1, status: 'passed', executionIndex: 7 })])).toEqual([
        expect.objectContaining({ executionIndex: 7 }),
      ]);
    });
  });

  describe('computeTrend()', () => {
    it('emits one point per day and omits empty days', () => {
      const trend = computeTrend([
        row({ testCaseId: 1, status: 'passed', finishedAt: new Date('2026-09-01T10:00:00.000Z'), executionId: 1 }),
        row({ testCaseId: 2, status: 'failed', finishedAt: new Date('2026-09-01T18:00:00.000Z'), executionId: 2 }),
        row({ testCaseId: 3, status: 'passed', finishedAt: new Date('2026-09-03T10:00:00.000Z'), executionId: 3 }),
      ]);

      expect(trend.map((point) => point.date)).toEqual(['2026-09-01', '2026-09-03']);
      expect(trend[0].errorRate).toBe(50);
      expect(trend[0].executionCount).toBe(2);
    });
  });

  describe('computeCounts()', () => {
    it('ignores other statuses', () => {
      const counts = computeCounts([
        row({ testCaseId: 1, status: 'passed' }),
        row({ testCaseId: 2, status: 'other' }),
      ]);
      expect(counts).toEqual({ passed: 1, failed: 0, skipped: 0, error: 0 });
    });
  });
});
