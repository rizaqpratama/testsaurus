import {
  TEST_CASE_STATUSES, TEST_CASE_PRIORITIES, TEST_CASE_AUTOMATION_COVERAGES,
  type TestCaseFilter, type TestCaseFilterValue, type TestCaseFilterPieSegment,
} from '@testsaurus/shared';

export const FILTER_PIE_METRIC = 'test_case_filter_pie';

export function completeFilter(filter: TestCaseFilter): TestCaseFilterValue {
  return { q: '', status: [], priority: [], coverage: [], tags: [], metadata: [], ...filter };
}

export function newPieSegment(index: number): TestCaseFilterPieSegment {
  return { id: crypto.randomUUID(), label: `Segment ${index}`, filter: {} };
}

export function pieSegmentColor(index: number): string {
  const token = ['--chart-4', '--chart-2', '--chart-3', '--chart-1', '--chart-5'][index % 5];
  return index < 5 ? `var(${token})` : `color-mix(in srgb, var(${token}) 65%, var(--foreground))`;
}

export function filterSummary(filter: TestCaseFilter): string {
  const values = [filter.q?.trim() ? `“${filter.q.trim()}”` : '', ...(filter.status ?? []),
    ...(filter.priority ?? []), ...(filter.coverage ?? []), ...(filter.tags ?? []),
    ...(filter.metadata ?? []).map(m => `${m.key}: ${m.value}`)].filter(Boolean);
  return values.length ? values.join(' · ') : 'All test cases in this project';
}

/** Keep invalid intermediate edits local; only complete configurations enter the draft. */
export function pieConfigError(config: Record<string, unknown>, title: string): string {
  if (!title.trim() || title.length > 120) return 'Enter a widget title of 1–120 characters.';
  if (!Array.isArray(config.segments) || config.segments.length < 1 || config.segments.length > 10)
    return 'Use between 1 and 10 segments.';
  const ids = new Set<string>();
  for (const segment of config.segments) {
    if (!segment || typeof segment.id !== 'string' || !segment.id.trim() || segment.id.trim() !== segment.id || segment.id.length > 80 || ids.has(segment.id))
      return 'Each segment needs a unique, stable identifier.';
    ids.add(segment.id);
    if (typeof segment.label !== 'string' || !segment.label.trim() || segment.label.length > 80)
      return 'Give every segment a name of 1–80 characters.';
    const filter = segment.filter;
    if (!filter || typeof filter !== 'object' || Array.isArray(filter)
      || Object.keys(filter).some(key => !['q', 'status', 'priority', 'coverage', 'tags', 'metadata'].includes(key)))
      return 'Check the segment filters.';
    if ('q' in filter && typeof filter.q !== 'string') return 'Search text must be a string.';
    for (const [key, allowed] of [['status', TEST_CASE_STATUSES], ['priority', TEST_CASE_PRIORITIES], ['coverage', TEST_CASE_AUTOMATION_COVERAGES], ['tags', null]] as const) {
      if (key in filter && (!Array.isArray(filter[key]) || filter[key].some((v: unknown) =>
        typeof v !== 'string' || (allowed && !(allowed as readonly string[]).includes(v))))) return 'Check the segment filters.';
    }
    if ('metadata' in filter && (!Array.isArray(filter.metadata) || filter.metadata.some((m: { key?: unknown; value?: unknown } | null) =>
      !m || typeof m.key !== 'string' || typeof m.value !== 'string'))) return 'Metadata needs a key and a value.';
  }
  return '';
}
