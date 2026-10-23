import type { AllureOutcome } from '@/types';

export const REPORT_OUTCOMES: AllureOutcome[] = ['passed', 'failed', 'broken', 'skipped', 'unknown'];

export const OUTCOME_LABELS: Record<AllureOutcome, string> = {
  passed: 'Passed',
  failed: 'Failed',
  broken: 'Broken',
  skipped: 'Skipped',
  unknown: 'Unknown',
};

const OUTCOME_CLASSES: Record<AllureOutcome, string> = {
  passed: 'bg-[var(--semantic-success)]/10 text-[var(--semantic-success)]',
  failed: 'bg-[var(--semantic-error)]/10 text-[var(--semantic-error)]',
  broken: 'bg-[var(--semantic-error)]/10 text-[var(--semantic-error)]',
  skipped: 'bg-[var(--surface-strong)] text-[var(--muted-foreground)]',
  unknown: 'bg-[var(--semantic-warning)]/15 text-[var(--ink)]',
};

export function OutcomeBadge({ outcome }: { outcome: AllureOutcome }) {
  return (
    <span className={`inline-flex items-center rounded-[var(--rounded-pill)] px-2.5 py-1 text-xs font-medium ${OUTCOME_CLASSES[outcome]}`}>
      {OUTCOME_LABELS[outcome]}
    </span>
  );
}

export function formatDuration(durationMs: number | null | undefined): string {
  if (durationMs == null || !Number.isFinite(durationMs) || durationMs < 0) return 'Duration unavailable';
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  const seconds = durationMs / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 2 : 1)} s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  return `${minutes}m ${remainder}s`;
}

export function formatTimestamp(value: string | number | Date | null | undefined): string {
  if (value == null) return 'Unavailable';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Unavailable';
  return date.toLocaleString();
}

export function safeExternalHref(value: string): string | null {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function displayReason(reason: string | null): string | null {
  if (!reason) return null;
  const known: Record<string, string> = {
    missing_allure: 'This execution did not include Allure results.',
    legacy_unavailable: 'This older execution has no retained Allure source.',
    source_unavailable: 'The retained report source is unavailable.',
    no_source: 'No Allure source has been attached to this execution.',
    no_allure_results: 'This execution did not include Allure results.',
    awaiting_evidence: 'Waiting for report evidence from this build attempt.',
    uncorrelated_evidence: 'The uploaded report could not be linked to a build attempt. Update the runner to send build information.',
  };
  return known[reason] ?? reason.replaceAll('_', ' ');
}

const REPORT_DIAGNOSTIC_MESSAGES: Record<string, string> = {
  carried_over_evidence: 'Some evidence was restored from an earlier job archive. It may include earlier attempts whose origin is unavailable.',
  generation_failed: 'Report generation failed.',
  report_details_omitted: 'Some report details were omitted because they could not be displayed safely.',
  report_detail_sanitized: 'Some scenario evidence was omitted because it could not be displayed safely.',
};

export function displayReportDiagnostic(diagnostic: string): string {
  return REPORT_DIAGNOSTIC_MESSAGES[diagnostic] ?? diagnostic;
}
