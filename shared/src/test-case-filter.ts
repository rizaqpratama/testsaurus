/** Filter value used by the test case picker. Empty groups do not narrow results. */
export interface TestCaseFilterValue {
  q: string;
  status: string[];
  priority: string[];
  coverage: string[];
  tags: string[];
  metadata: { key: string; value: string }[];
}

/** Persisted filters may omit empty groups; an empty object matches the project. */
export type TestCaseFilter = Partial<TestCaseFilterValue>;

export interface TestCaseFilterPieSegment {
  /** Stable identity retained when the segment is renamed or reordered. */
  id: string;
  label: string;
  filter: TestCaseFilter;
}

/** Counts are independent and summed by the pie view; no deduplication or Other slice. */
export interface TestCaseFilterPieConfig {
  segments: TestCaseFilterPieSegment[];
}
