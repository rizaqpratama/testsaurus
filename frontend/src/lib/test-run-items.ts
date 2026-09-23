import type { TestRunExecution, TestRunItem } from '@/types';
import { extractSnapshotContent } from '@/lib/gherkin';

export function isOutlineParentItem(item: TestRunItem): boolean {
  return item.parentOutlineId == null
    && item.outlineIdx == null
    && /^\s*Scenario Outline\s*:/im.test(extractSnapshotContent(item.snapshotSteps));
}

export function isDraftExecution(execution: TestRunExecution | null | undefined): boolean {
  return Boolean(
    execution &&
    (execution.status === 'created' || execution.status === 'not_started') &&
    !execution.startedAt &&
    !execution.githubRunId,
  );
}

export function buildOutlineRowRef(
  parent: TestRunItem,
  outlineIdx: number,
  siblings: TestRunItem[],
): string | null {
  const siblingRef = siblings.find((item) => item.tcRefId)?.tcRefId;
  if (siblingRef) {
    const separator = siblingRef.lastIndexOf('#');
    const refId = separator >= 0 ? siblingRef.slice(0, separator) : siblingRef;
    return `${refId}#${outlineIdx}`;
  }
  const liveRef = parent.testCase?.refId?.trim().replace(/^@/, '');
  if (!liveRef) return null;
  return `${liveRef}#${outlineIdx}`;
}

export function outlineParentRef(parent: TestRunItem, siblings: TestRunItem[]): string {
  const siblingRef = siblings.find((item) => item.tcRefId)?.tcRefId;
  if (siblingRef) {
    const separator = siblingRef.lastIndexOf('#');
    return separator >= 0 ? siblingRef.slice(0, separator) : siblingRef;
  }
  return parent.testCase?.refId?.replace(/^@/, '') ?? 'Outline';
}

export type DisplayEntry =
  | { kind: 'plain'; item: TestRunItem }
  | { kind: 'outline'; parent: TestRunItem; children: TestRunItem[] };

export function buildDisplayEntries(items: TestRunItem[]): DisplayEntry[] {
  const childrenByParent = new Map<number, TestRunItem[]>();
  for (const item of items) {
    if (item.parentOutlineId == null) continue;
    const list = childrenByParent.get(item.parentOutlineId) ?? [];
    list.push(item);
    childrenByParent.set(item.parentOutlineId, list);
  }
  for (const children of childrenByParent.values()) {
    children.sort((a, b) => (a.outlineIdx ?? 0) - (b.outlineIdx ?? 0));
  }

  const entries: DisplayEntry[] = [];
  for (const item of items) {
    if (item.parentOutlineId != null) continue;
    if (isOutlineParentItem(item)) {
      entries.push({
        kind: 'outline',
        parent: item,
        children: childrenByParent.get(item.id) ?? [],
      });
    } else {
      entries.push({ kind: 'plain', item });
    }
  }
  return entries;
}

export function executableItems(items: TestRunItem[]): TestRunItem[] {
  return items.filter((item) => !isOutlineParentItem(item));
}

export function orderedExecutableItems(items: TestRunItem[]): TestRunItem[] {
  const entries = buildDisplayEntries(items);
  const ordered: TestRunItem[] = [];
  for (const entry of entries) {
    if (entry.kind === 'plain') ordered.push(entry.item);
    else ordered.push(...entry.children);
  }
  return ordered.length ? ordered : executableItems(items);
}

export function itemMatchesFilters(
  item: TestRunItem,
  filters: {
    statusFilter: Set<string>;
    search: string;
    assigneeFilter: string;
    unassignedSentinel: string;
  },
): boolean {
  if (filters.statusFilter.size > 0 && !filters.statusFilter.has(item.executionStatus)) {
    return false;
  }
  if (filters.assigneeFilter) {
    const assigned = item.assignedTo?.trim() ?? '';
    if (filters.assigneeFilter === filters.unassignedSentinel ? assigned !== '' : assigned !== filters.assigneeFilter) {
      return false;
    }
  }
  if (filters.search) {
    const title = (item.snapshotTitle || item.testCase?.title || '').toLowerCase();
    const refId = (item.tcRefId ?? item.testCase?.refId ?? '').toLowerCase();
    if (!title.includes(filters.search) && !refId.includes(filters.search)) {
      return false;
    }
  }
  return true;
}
