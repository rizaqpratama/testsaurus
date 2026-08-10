import { useCallback, useEffect, useRef, useState } from 'react';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCaseSort } from '@/lib/api/test-cases';
import type { TestCase } from '@/types';

/** Round-trips vs response size. 200 keeps a 1,000-case project to five requests. */
export const FILTER_PAGE_SIZE = 200;

/**
 * An empty filter matches the whole project, so the page loop needs a stop.
 * Truncating silently is the failure mode this replaced, so hitting the cap is
 * reported rather than swallowed.
 */
export const FILTER_MAX_PAGES = 20;

export interface TestCaseFilterValue {
  q: string;
  status: string[];
  priority: string[];
  coverage: string[];
  tags: string[];
  metadata: { key: string; value: string }[];
}

export const EMPTY_FILTER: TestCaseFilterValue = {
  q: '',
  status: [],
  priority: [],
  coverage: [],
  tags: [],
  metadata: [],
};

/** True when nothing is narrowing — applying in that state loads the whole project. */
export function isFilterEmpty(value: TestCaseFilterValue): boolean {
  return (
    value.q.trim() === '' &&
    value.status.length === 0 &&
    value.priority.length === 0 &&
    value.coverage.length === 0 &&
    value.tags.length === 0 &&
    value.metadata.length === 0
  );
}

/** Omits empty groups entirely — the API treats absent as "no filter". */
function toQuery(value: TestCaseFilterValue, projectId: number, page: number, sort?: TestCaseSort) {
  const trimmed = value.q.trim();
  return {
    projectId,
    page,
    limit: FILTER_PAGE_SIZE,
    // The tree groups results per folder, so within-folder order is what the
    // user actually sees — the page-level sort applies here too.
    ...sort,
    ...(trimmed ? { q: trimmed } : {}),
    ...(value.status.length ? { status: value.status } : {}),
    ...(value.priority.length ? { priority: value.priority } : {}),
    ...(value.coverage.length ? { automationTestCoverage: value.coverage } : {}),
    ...(value.tags.length ? { tags: value.tags } : {}),
    ...(value.metadata.length ? { metadata: value.metadata } : {}),
  };
}

export interface UseTestCaseFilterResult {
  /** Edited by the panel; nothing fetches until apply(). */
  draft: TestCaseFilterValue;
  setDraft: (next: TestCaseFilterValue) => void;
  /** Null until a filter has been executed — the tree stays in its normal lazy mode. */
  applied: TestCaseFilterValue | null;
  apply: () => void;
  clear: () => void;
  results: TestCase[] | null;
  loading: boolean;
  /** How many have arrived so far, for progress while paging. */
  loadedCount: number;
  /** meta.total from the backend — may exceed what the tree can render (see ProjectTree). */
  total: number;
  error: string;
  capped: boolean;
}

/**
 * Filter state for the test-case tree.
 *
 * Unlike the debounced search it replaces, this runs only when the user asks,
 * and then loads *every* page rather than the first hundred — so "select all
 * shown" and the result count mean what they say.
 */
export function useTestCaseFilter(projectId: number, sort?: TestCaseSort): UseTestCaseFilterResult {
  const [draft, setDraft] = useState<TestCaseFilterValue>(EMPTY_FILTER);
  const [applied, setApplied] = useState<TestCaseFilterValue | null>(null);
  const [results, setResults] = useState<TestCase[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadedCount, setLoadedCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [capped, setCapped] = useState(false);

  // Guards against a superseded run overwriting a newer one — the loop spans
  // several awaits, so a second apply can easily start mid-flight.
  const runIdRef = useRef(0);

  // Ref so `run` keeps a stable identity; a sort change re-runs via the effect below.
  const sortRef = useRef(sort);
  sortRef.current = sort;

  const run = useCallback(
    async (value: TestCaseFilterValue) => {
      const runId = ++runIdRef.current;
      setLoading(true);
      setError('');
      setCapped(false);
      setLoadedCount(0);

      const collected: TestCase[] = [];
      try {
        for (let page = 1; page <= FILTER_MAX_PAGES; page++) {
          const res = await testCasesApi.search(toQuery(value, projectId, page, sortRef.current));
          if (runIdRef.current !== runId) return;

          collected.push(...(res.data ?? []));
          const pages = res.meta?.pages ?? 1;

          setLoadedCount(collected.length);
          setTotal(res.meta?.total ?? collected.length);
          // Publish each page as it lands so the tree fills in progressively.
          setResults([...collected]);

          if (page >= pages) break;
          if (page === FILTER_MAX_PAGES) setCapped(true);
        }
      } catch (err: any) {
        if (runIdRef.current !== runId) return;
        // Resolving to [] here would render as "no matches", which is
        // indistinguishable from a genuinely empty result.
        setError(err?.message || 'Could not load the filtered test cases.');
        setResults([]);
      } finally {
        if (runIdRef.current === runId) setLoading(false);
      }
    },
    [projectId],
  );

  /**
   * Runs with no filter set too — that is a deliberate "load everything",
   * bounded by FILTER_MAX_PAGES like any other query.
   */
  const apply = useCallback(() => {
    setApplied(draft);
    void run(draft);
  }, [draft, run]);

  // Changing the sort while results are showing re-fetches them in the new
  // order rather than leaving the list contradicting the control.
  const sortKey = `${sort?.sortBy ?? ''}:${sort?.sortDir ?? ''}`;
  const appliedRef = useRef(applied);
  appliedRef.current = applied;
  useEffect(() => {
    if (appliedRef.current) void run(appliedRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortKey, run]);

  const clear = useCallback(() => {
    runIdRef.current += 1;
    setDraft(EMPTY_FILTER);
    setApplied(null);
    setResults(null);
    setLoading(false);
    setLoadedCount(0);
    setTotal(0);
    setError('');
    setCapped(false);
  }, []);

  return {
    draft,
    setDraft,
    applied,
    apply,
    clear,
    results,
    loading,
    loadedCount,
    total,
    error,
    capped,
  };
}
