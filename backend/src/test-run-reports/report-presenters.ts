import {
  toReportOutcome,
  type AllureReportOutcome,
  type TestRunReportOverview,
  type TestRunReportOverviewGroup,
  type TestRunReportPollStatus,
  type TestRunReportScenarioDetail,
  type TestRunReportStatusCounts,
  type TestRunReportTreeNode,
  type TestRunReportTreeResponse,
  type TestRunReportTreeView,
} from '@testsaurus/shared';
import type { ParsedAllureStep } from './allure-zip-parser';
import type { TestRunReportScenario } from '../test-execution/domain/test-run-report-scenario.entity';

export function emptyStatusCounts(): TestRunReportStatusCounts {
  return { passed: 0, failed: 0, skipped: 0, error: 0, total: 0 };
}

export function incrementOutcome(counts: TestRunReportStatusCounts, outcome: AllureReportOutcome): void {
  counts[outcome] += 1;
  counts.total += 1;
}

const HIERARCHY: Record<TestRunReportTreeView, string[]> = {
  suites: ['parentSuite', 'suite', 'subSuite'],
  behaviors: ['epic', 'feature', 'story'],
  packages: ['package', 'testClass', 'testMethod'],
};

export function groupLabel(
  scenario: Pick<TestRunReportScenario, 'labels'>,
  view: TestRunReportTreeView,
): string {
  return labelPath(scenario.labels, view).join(' / ');
}

export function labelPath(
  labels: { name: string; value: string }[],
  view: TestRunReportTreeView,
): string[] {
  const path: string[] = [];
  for (const name of HIERARCHY[view]) {
    const value = labels.find((label) => label.name === name)?.value?.trim();
    if (value) path.push(value);
  }
  return path.length ? path : ['(root)'];
}

export type ScenarioTreeRow = {
  allureUuid: string;
  name: string;
  labels: { name: string; value: string }[];
  originalStatus: string;
  start: number | null;
  stop: number | null;
  mappingState?: TestRunReportScenario['mappingState'];
  testRunItemId?: number | null;
};

export function buildScenarioTree(rows: ScenarioTreeRow[], view: TestRunReportTreeView): TestRunReportTreeNode[] {
  type Bucket = { node: TestRunReportTreeNode; groups: Map<string, Bucket> };
  const root = new Map<string, Bucket>();

  const ensure = (
    level: Map<string, Bucket>,
    parentChildren: TestRunReportTreeNode[] | null,
    segment: string,
    path: string[],
  ): Bucket => {
    let bucket = level.get(segment);
    if (!bucket) {
      bucket = {
        node: {
          id: `${view}:${path.join('\u0001')}`,
          kind: 'group',
          name: segment,
          path: [...path],
          counts: emptyStatusCounts(),
          children: [],
        },
        groups: new Map(),
      };
      level.set(segment, bucket);
      parentChildren?.push(bucket.node);
    }
    return bucket;
  };

  for (const row of rows) {
    const path = labelPath(row.labels, view);
    let level = root;
    let parentChildren: TestRunReportTreeNode[] | null = null;
    const ancestors: Bucket[] = [];
    for (let i = 0; i < path.length; i += 1) {
      const bucket = ensure(level, parentChildren, path[i], path.slice(0, i + 1));
      ancestors.push(bucket);
      parentChildren = bucket.node.children!;
      level = bucket.groups;
    }
    const parent = ancestors[ancestors.length - 1];
    parent.node.children!.push({
      id: row.allureUuid,
      kind: 'scenario',
      name: row.name,
      path,
      outcome: toReportOutcome(row.originalStatus),
      durationMs: row.start != null && row.stop != null ? row.stop - row.start : null,
      scenarioUuid: row.allureUuid,
      mappingState: row.mappingState,
      testRunItemId: row.testRunItemId,
    });
    for (const ancestor of ancestors) incrementOutcome(ancestor.node.counts!, toReportOutcome(row.originalStatus));
  }

  const sortGroups = (nodes: TestRunReportTreeNode[]): TestRunReportTreeNode[] =>
    nodes
      .map((node) =>
        node.kind === 'group' && node.children
          ? { ...node, children: sortGroups(node.children) }
          : node,
      )
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'group' ? -1 : 1;
        const aFailed = (a.counts?.failed ?? 0) + (a.counts?.error ?? 0);
        const bFailed = (b.counts?.failed ?? 0) + (b.counts?.error ?? 0);
        if (aFailed !== bFailed) return bFailed - aFailed;
        return a.name.localeCompare(b.name);
      });

  return sortGroups([...root.values()].map((bucket) => bucket.node));
}

export function attachmentIndexKeys(input: {
  stepPath: string | null;
  fixtureKind: string | null;
  zipSourcePath: string;
}): string[] {
  const sources = new Set<string>([input.zipSourcePath]);
  const base = input.zipSourcePath.split('/').pop();
  if (base) sources.add(base);
  const head = [input.fixtureKind, input.stepPath].filter((part): part is string => !!part).join('\0');
  return [...sources].map((source) => (head ? `${head}\0${source}` : source));
}

export function buildOverviewGroups(
  scenarios: TestRunReportScenario[],
  view: 'suites' | 'behaviors',
): TestRunReportOverviewGroup[] {
  const treeView: TestRunReportTreeView = view;
  const map = new Map<string, TestRunReportStatusCounts>();
  for (const scenario of scenarios) {
    if (!scenario.isLatestAttempt) continue;
    const name = groupLabel(scenario, treeView);
    const counts = map.get(name) ?? emptyStatusCounts();
    incrementOutcome(counts, toReportOutcome(scenario.originalStatus));
    map.set(name, counts);
  }
  return [...map.entries()]
    .map(([name, counts]) => ({ name, counts }))
    .sort((a, b) => {
      const aFailed = a.counts.failed + a.counts.error;
      const bFailed = b.counts.failed + b.counts.error;
      if (aFailed !== bFailed) return bFailed - aFailed;
      return a.name.localeCompare(b.name);
    });
}

export function isAttachmentPreviewable(mediaType: string): boolean {
  const type = mediaType.toLowerCase();
  if (type === 'image/svg+xml' || type === 'text/html' || type === 'application/xhtml+xml') return false;
  if (type.startsWith('image/')) return true;
  if (type.startsWith('text/') && type !== 'text/html') return true;
  if (type === 'application/json' || type === 'application/xml') return true;
  return false;
}

export function serializeStepTree(
  steps: ParsedAllureStep[] | Record<string, unknown>[],
  attachmentIndex: Map<string, { id: string; name: string; mediaType: string; size: number | null }>,
  stepPathPrefix: string[] = [],
  fixtureKind: string | null = null,
): Record<string, unknown>[] {
  return (steps as ParsedAllureStep[]).map((step) => {
    const path = [...stepPathPrefix, step.name];
    const pathKey = [fixtureKind, path.join('\0')].filter((part): part is string => !!part).join('\0');
    return {
      name: step.name,
      status: toReportOutcome(step.status),
      start: step.start,
      stop: step.stop,
      message: step.message ?? null,
      trace: step.trace ?? null,
      parameters: step.parameters ?? [],
      attachments: (step.attachments ?? [])
        .map((a) => attachmentIndex.get(`${pathKey}\0${a.source}`))
        .filter(Boolean),
      steps: serializeStepTree(step.steps ?? [], attachmentIndex, path, fixtureKind),
    };
  });
}

export function toPollStatus(input: {
  status: TestRunReportPollStatus['status'];
  generationId: string | null;
  revision: number | null;
  errorSummary: string | null;
}): TestRunReportPollStatus {
  return {
    status: input.status,
    generationId: input.generationId,
    revision: input.revision,
    diagnostic: input.errorSummary ? sanitizeDiagnostic(input.errorSummary) : null,
  };
}

export function sanitizeDiagnostic(message: string): string {
  return message
    .replace(/test-run-reports\/[^\s]+/g, '[storage]')
    .replace(/s3:\/\/[^\s]+/g, '[storage]')
    .slice(0, 500);
}

export function stubDeferredTree(view: TestRunReportTreeView): TestRunReportTreeResponse {
  return {
    status: 'ready',
    view,
    total: 0,
    filtered: 0,
    offset: 0,
    limit: 0,
    counts: emptyStatusCounts(),
    nodes: [],
  };
}

export function buildOverviewShell(
  partial: Omit<TestRunReportOverview, 'summary' | 'suites' | 'behaviors'> & {
    summary?: TestRunReportStatusCounts;
  },
): TestRunReportOverview {
  return {
    ...partial,
    summary: partial.summary ?? emptyStatusCounts(),
    suites: [],
    behaviors: [],
  };
}

export type ScenarioDetailMapper = (
  scenario: TestRunReportScenario,
  attempts: TestRunReportScenario[],
) => TestRunReportScenarioDetail;
