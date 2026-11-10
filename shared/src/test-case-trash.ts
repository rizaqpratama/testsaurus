/** Days a deleted test case stays recoverable in the project Trash. */
export const TEST_CASE_TRASH_RETENTION_DAYS = 30;

export type TestCaseSourceState = 'live' | 'trashed' | 'purged';

export interface TestCaseDeleteImpactRun {
  id: number;
  name: string;
  status: string;
  executionMode: 'manual' | 'automated';
  /** True when the case is part of this run's next execution (configured scope). */
  inFutureScope: boolean;
}

export interface TestCaseDeleteImpactCase {
  id: number;
  refId: string;
  title: string;
  runs: TestCaseDeleteImpactRun[];
  /** Cases that call this embedded scenario via `call("title")`. */
  usedByCases: { id: number; refId: string; title: string }[];
}

export interface TestCaseDeleteImpact {
  /** Number of cases selected for deletion. */
  selectedCount: number;
  /** Selected cases that appear in a test run or are used by other cases. */
  referenced: TestCaseDeleteImpactCase[];
  /** What the user must type: a refId (single case) or a count (bulk), null if none needed. */
  confirmationRequired: string | null;
  confirmationKind: 'ref-id' | 'count' | null;
}

export interface TrashedTestCase {
  id: number;
  refId: string;
  title: string;
  folderPath: string[];
  deletedAt: string | Date;
  deletedById: number | null;
  trashBatchId: string | null;
  daysRemaining: number;
  isEmbedded: boolean;
}

export type TestCaseTrashRemovalKind = 'configured' | 'outline_selection' | 'layout_assignment';

export interface TestCaseTrashRemoval {
  id: number;
  testCaseId: number;
  trashBatchId: string;
  kind: TestCaseTrashRemovalKind;
  testRunId: number | null;
  testRunName: string | null;
  jobName: string | null;
}

export interface TestCaseRestoreResult {
  restored: { id: number; refId: string; title: string; folderResult: 'original' | 'recreated' | 'root' }[];
  /** Future-scope removals the user can review and re-apply; nothing is re-added automatically. */
  pendingScope: TestCaseTrashRemoval[];
}

export type TestCaseConfirmationKind = 'ref-id' | 'count';

/** Pure helper shared by the dialog and the server so both ask for the same thing. */
export function requiredDeleteConfirmation(
  selectedCount: number,
  referenced: { refId: string }[],
): { value: string; kind: TestCaseConfirmationKind } | null {
  if (referenced.length === 0) return null;
  if (selectedCount === 1) return { value: referenced[0].refId, kind: 'ref-id' };
  return { value: String(referenced.length), kind: 'count' };
}

export function isDeleteConfirmed(expected: string | null, typed: string | undefined | null): boolean {
  if (expected == null) return true;
  return (typed ?? '').trim().toLowerCase() === expected.trim().toLowerCase();
}

export const TEST_CASE_TRASH_PURGE_JOB_TYPE = 'test-case-trash-purge';

/** Source state of a run item, derived from the fields persisted on it. */
export function getTestCaseSourceState(item: {
  testCaseId: number | null;
  sourceDeletedAt?: string | Date | null;
}): TestCaseSourceState {
  // Only an explicit null means purged: the API always sends the field.
  if (item.testCaseId === null) return 'purged';
  return item.sourceDeletedAt ? 'trashed' : 'live';
}
