import { ListChecks, Workflow } from 'lucide-react';

export type TestRunExecutionMode = 'manual' | 'automated';

interface Props {
  onSelect: (mode: TestRunExecutionMode) => void;
}

const RUN_TYPES = [
  {
    mode: 'manual',
    title: 'Manual test run',
    description: 'Assign test cases for people to execute and record results manually.',
    icon: ListChecks,
  },
  {
    mode: 'automated',
    title: 'Automated test run',
    description: 'Connect a GitHub workflow, choose a branch, and define the execution scope.',
    icon: Workflow,
  },
] as const;

export default function TestRunTypePicker({ onSelect }: Props) {
  return (
    <div className="grid max-w-4xl gap-4 md:grid-cols-2" role="group" aria-label="Test run type">
      {RUN_TYPES.map(({ mode, title, description, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          onClick={() => onSelect(mode)}
          className="group flex min-h-44 flex-col items-start gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6 text-left transition-colors hover:border-[var(--primary)] hover:bg-[var(--canvas-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/40"
          data-testid={`test-run-type-${mode}`}
        >
          <span className="flex size-10 items-center justify-center rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] text-[var(--primary)] group-hover:bg-[var(--primary)] group-hover:text-[var(--on-primary)]">
            <Icon aria-hidden="true" className="size-5" />
          </span>
          <span className="flex flex-col gap-1">
            <span className="text-[var(--title-md)] font-semibold text-[var(--ink)]">{title}</span>
            <span className="text-[var(--body-sm)] text-[var(--muted)]">{description}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
