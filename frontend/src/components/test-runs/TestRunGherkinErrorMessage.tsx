import Link from 'next/link';

/** API errors that block a run because source Gherkin is invalid. */
export function isGherkinRunBlockError(message: string): boolean {
  return /invalid Gherkin|Cannot create test run:.*invalid Gherkin/i.test(message.trim());
}

type TestRunGherkinErrorMessageProps = {
  projectId: number;
  message: string;
  className?: string;
};

/** Shown when create/add-to-run is blocked by invalid source Gherkin. */
export default function TestRunGherkinErrorMessage({ projectId, message, className }: TestRunGherkinErrorMessageProps) {
  if (!isGherkinRunBlockError(message)) {
    return <p className={className ?? 'text-sm text-[var(--destructive)]'}>{message}</p>;
  }

  const reviewHref = `/projects/${projectId}/review-anomaly/invalid-gherkin`;

  return (
    <div role="alert" className={className ?? 'flex flex-col gap-2 text-sm text-[var(--destructive)]'}>
      <p>{message}</p>
      <p className="text-[var(--foreground)]">
        <Link href={reviewHref} className="font-medium text-[var(--accent)] hover:underline">
          Open Review Anomaly → Invalid Gherkin
        </Link>
        <span className="text-[var(--muted-foreground)]">
          {' '}
          to see the full list, fix Gherkin there, then return and create the run again.
        </span>
      </p>
    </div>
  );
}
