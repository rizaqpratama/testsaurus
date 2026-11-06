import Link from 'next/link';

/** API errors that block a run because source Gherkin is invalid. */
export function isGherkinRunBlockError(message: string): boolean {
  return /invalid Gherkin|Cannot create test run:.*invalid Gherkin/i.test(message.trim());
}

type TestRunGherkinErrorMessageProps = {
  projectId: number;
  message: string;
  className?: string;
  /** When set, recovery points at this run's own invalid-Gherkin review instead of the project list. */
  runId?: number;
  /** Set false when another live region already announces the same message. */
  announce?: boolean;
};

/** Shown when create/add-to-run is blocked by invalid source Gherkin. */
export default function TestRunGherkinErrorMessage({ projectId, message, className, runId, announce = true }: TestRunGherkinErrorMessageProps) {
  if (!isGherkinRunBlockError(message)) {
    return <p role={announce ? 'alert' : undefined} className={className ?? 'text-sm text-[var(--destructive)]'}>{message}</p>;
  }

  const reviewHref = runId === undefined
    ? `/projects/${projectId}/review-anomaly/invalid-gherkin`
    : `/projects/${projectId}/test-runs/${runId}/review#invalid-gherkin`;

  return (
    <div role={announce ? 'alert' : undefined} className={className ?? 'flex flex-col gap-2 text-sm text-[var(--destructive)]'}>
      <p>{message}</p>
      <p className="text-[var(--foreground)]">
        <Link href={reviewHref} className="font-medium text-[var(--accent)] hover:underline">
          {runId === undefined ? 'Open Review Anomaly → Invalid Gherkin' : 'Review this run\'s invalid Gherkin cases'}
        </Link>
        <span className="text-[var(--muted-foreground)]">
          {' '}
          {runId === undefined ? 'to see the full list, fix Gherkin there, then return and create the run again.' : 'to see which cases block the next execution, fix them, then start again.'}
        </span>
      </p>
    </div>
  );
}
