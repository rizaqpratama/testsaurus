import { cn } from '@/lib/cn';

export function formatTestCaseRefTitle(reference: string, title: string): string {
  return `${reference} — ${title}`;
}

type TestCaseRefTitleProps = {
  reference: string;
  title: string;
  /** Max visible lines; `full` wraps with no ellipsis. */
  titleLines?: 2 | 3 | 'full';
  /** Native tooltip with full ref + title (omit when a parent link sets its own). */
  showTooltip?: boolean;
  referenceClassName?: string;
  titleClassName?: string;
  className?: string;
};

export default function TestCaseRefTitle({
  reference,
  title,
  titleLines = 2,
  showTooltip = true,
  referenceClassName,
  titleClassName,
  className,
}: TestCaseRefTitleProps) {
  const clampClass =
    titleLines === 'full' ? null : titleLines === 3 ? 'line-clamp-3' : 'line-clamp-2';

  return (
    <span
      className={cn('flex min-w-0 items-start gap-2', className)}
      title={showTooltip ? formatTestCaseRefTitle(reference, title) : undefined}
    >
      <span className={cn('shrink-0 font-mono text-xs text-[var(--muted-foreground)]', referenceClassName)}>
        {reference}
      </span>
      <span
        className={cn(
          'min-w-0 flex-1 break-words text-[var(--foreground)]',
          clampClass,
          titleClassName,
        )}
      >
        {title}
      </span>
    </span>
  );
}
