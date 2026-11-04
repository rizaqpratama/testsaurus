import type { TestRunIngestDiagnostics } from '@/types';

export const DRIFT_GUIDANCE = {
  duplicate_ref: {
    title: 'Repeated test IDs',
    explanation: 'Several results use the same test ID.',
    nextStep: 'Check for repeated feature tags or retry reports.',
    action:
      'Check feature tags and merged reports. Give different scenarios distinct references. For retries, publish one final JUnit result per reference and keep retry history in Allure.',
  },
  conflicting_results: {
    title: 'Competing results for one case',
    explanation: 'Different reported identities point to the same selected case.',
    nextStep: 'Check that each selected test has one final result.',
    action:
      'Check for a mix of plain references and indexed row references, or reports from different executions. Align the scenario definitions and regenerate the report without discarding failure evidence.',
  },
  index_mismatch: {
    title: 'Scenario and outline rows differ',
    explanation:
      'The report and this build share a test ID, but one side is a plain scenario and the other is an example row. The result was not applied.',
    nextStep:
      'Compare the reported IDs with the IDs selected in this build. An ID ending in #0 is an example row. An ID without # is a plain scenario.',
    action:
      'Use the same shape in Testsaurus and the feature file. Keep the Scenario Outline and select those example rows, or use a plain scenario on both sides. Row indexes start at #0 and follow source order across Examples blocks.',
  },
  invalid_ref: {
    title: 'Invalid reference format',
    explanation: 'The report contains a reference that Testsaurus cannot read.',
    nextStep: 'Check that the report uses the exact test ID shown in Testsaurus.',
    action:
      'Use the exact case reference shown in Testsaurus. An outline row suffix must be a non-negative, zero-based integer such as #0. Correct the feature tag or reporter and generate a fresh report.',
  },
  missing_ref: {
    title: 'Missing test IDs',
    explanation: 'These results don’t identify a test case.',
    nextStep: 'Ask your automation maintainer to check the report’s test IDs.',
    action:
      'Configure the reporter to emit JUnit tcRefId or the Allure testsaurus.ref label. Check the reporting library version, project ID, API URL and API-key access so the reporter can load the project.',
  },
  unmatched: {
    title: 'Reported cases are outside the selection',
    explanation: 'No selected case matches these reported references.',
    nextStep: 'Check the test IDs and the cases selected for this build.',
    action:
      'Check for a mistyped tag or the wrong project. If the case should run, add it to the next build selection; otherwise correct the runner filter so it runs only the intended cases. A matching title does not override a different reference.',
  },
  ambiguous: {
    title: 'The case identity is ambiguous',
    explanation: 'More than one selected case could match the reported identity or title.',
    nextStep: 'Give each scenario and example row a distinct test ID.',
    action:
      'Give different cases distinct references and emit the exact reference for each scenario and outline row. Avoid relying on scenario titles alone to identify a result.',
  },
  attempt_selection_mismatch: {
    title: 'Results do not match the dispatched selection',
    explanation: 'The report contains an unexpected or repeated reference for this execution attempt.',
    nextStep: 'Check that the runner used this build’s saved test selection.',
    action:
      'Compare the runner filter with this build’s selected references and saved source revision. Remove duplicate report entries and verify that every result belongs to this execution. Use a new build when changing source or selection.',
  },
  missing_result: {
    title: 'Selected tests did not report a result',
    explanation: 'Some selected references are missing from the report; their previous outcomes were retained.',
    nextStep: 'Check the runner logs and report upload for the missing tests.',
    action:
      'Check runner logs, test collection and report upload for the missing references. Confirm those scenarios exist at the saved source revision and were not filtered out. Restore complete reporting before verifying the build again.',
  },
  interrupted: {
    title: 'Execution ended before results arrived',
    explanation: 'The attempt ended without reporting these selected tests; their previous outcomes were retained.',
    nextStep: 'Check for a cancelled job, setup failure or report upload error.',
    action:
      'Check the job for cancellation, setup failures or upload errors. Confirm the callback reached Testsaurus and resolve the execution or reporting failure before running again.',
  },
  attributed: {
    title: 'Matched results with different definitions',
    explanation:
      'An automation outline row was matched to a plain case because the reference was unambiguous. Its reported outcome was kept.',
    nextStep: 'Align the test definitions in Testsaurus and automation.',
    action:
      'Align the case definitions in Testsaurus and automation: use the same complete Scenario Outline, or separate scenarios with explicit row references. Verify the correction in a new build.',
  },
  other: {
    title: 'Other report differences',
    explanation: 'The report contains a difference that needs a closer look.',
    nextStep: 'Ask your automation maintainer to review the reporting details.',
    action:
      'Review the technical details and runner logs. Compare the reported references with the selected cases, then correct the automation, selection or reporting configuration.',
  },
} as const;

export type DriftIssueKind = keyof typeof DRIFT_GUIDANCE;

export interface DriftIssue {
  kind: DriftIssueKind;
  refs: string[];
  titles: string[];
  matchedRefs: string[];
  resultCount: number;
  failureCount: number;
}

export function normalizeReportedRef(ref: string): string {
  return ref.trim().replace(/^@/, '');
}

export function baseReportedRef(ref: string): string {
  return normalizeReportedRef(ref).replace(/#\d+$/, '');
}

function issueKind(reason: string, ref: string | null): DriftIssueKind {
  if (!ref?.trim() && ['unmatched', 'attempt_selection_mismatch'].includes(reason)) return 'missing_ref';
  return Object.prototype.hasOwnProperty.call(DRIFT_GUIDANCE, reason) ? (reason as DriftIssueKind) : 'other';
}

/** Group structured results and older warning strings without counting the same evidence twice. */
export function buildIngestDriftIssues(diagnostics: TestRunIngestDiagnostics): DriftIssue[] {
  const groups = new Map<DriftIssueKind, DriftIssue>();
  const reported = new Set<string>();
  const add = (kind: DriftIssueKind, ref?: string | null, title?: string | null) => {
    let group = groups.get(kind);
    if (!group) {
      group = { kind, refs: [], titles: [], matchedRefs: [], resultCount: 0, failureCount: 0 };
      groups.set(kind, group);
    }
    if (ref?.trim()) {
      const normalized = normalizeReportedRef(ref);
      if (!group.refs.includes(normalized)) group.refs.push(normalized);
    } else if (title && !group.titles.includes(title)) group.titles.push(title);
    return group;
  };

  for (const result of diagnostics.unattributedResults ?? []) {
    const group = add(issueKind(result.reason, result.tcRefId), result.tcRefId, result.title);
    group.resultCount += 1;
    if (result.status === 'failed' || result.status === 'error') group.failureCount += 1;
    reported.add(`${group.kind}:${normalizeReportedRef(result.tcRefId ?? result.title ?? '')}`);
  }

  for (const message of diagnostics.driftedRefs ?? []) {
    const mapping = message.match(/^(\S+)\s*->\s*(\S+):/);
    if (mapping) {
      const group = add('attributed', mapping[1]);
      const target = normalizeReportedRef(mapping[2]);
      if (!group.matchedRefs.includes(target)) group.matchedRefs.push(target);
      continue;
    }
    const warning = message.match(/^([^:]+):\s*(.*)$/);
    if (!warning) {
      add('other');
      continue;
    }
    const [, ref, detail] = warning;
    const reason = detail.split(/[\s;(]/)[0];
    const kind = detail.startsWith('missing rerun result')
      ? 'missing_result'
      : detail.startsWith('attempt interrupted before results arrived')
        ? 'interrupted'
        : detail.startsWith('unexpected or duplicate attempt result')
          ? issueKind('attempt_selection_mismatch', ref === 'Unknown' ? null : ref)
          : issueKind(reason, ref);
    const identity = kind === 'missing_ref' && ref === 'Unknown' ? '' : normalizeReportedRef(ref);
    if (!reported.has(`${kind}:${identity}`)) add(kind, identity);
  }

  return (Object.keys(DRIFT_GUIDANCE) as DriftIssueKind[]).flatMap((kind) => {
    const group = groups.get(kind);
    return group ? [group] : [];
  });
}
