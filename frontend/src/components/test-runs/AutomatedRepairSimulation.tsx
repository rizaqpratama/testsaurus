'use client';

import { Check, CircleDot, LoaderCircle, RefreshCw } from 'lucide-react';
import Button from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import type { LocalSimulationStage } from './AutomatedRepairLab.types';

export const LOCAL_SIMULATION_STAGES: Exclude<LocalSimulationStage, 'idle'>[] = [
  'queued',
  'preparing',
  'investigating',
  'complete',
];

export const LOCAL_SIMULATION_LABELS: Record<Exclude<LocalSimulationStage, 'idle'>, string> = {
  queued: 'Selected failures captured in this browser',
  preparing: 'Repository checkout skipped in local demo',
  investigating: 'Codex CLI skipped in local demo',
  complete: 'Demo finished; no repair job or code change was created',
};

export function AutomatedRepairSimulationControls({
  stage,
  disabled,
  onRun,
}: {
  stage: LocalSimulationStage;
  disabled: boolean;
  onRun: () => void;
}) {
  const inProgress = ['queued', 'preparing', 'investigating'].includes(stage);
  return (
    <Button type="button" variant="outline" disabled={disabled || inProgress} onClick={onRun} data-testid="simulate-repair-button">
      {inProgress ? <LoaderCircle aria-hidden="true" className="animate-spin" data-icon="inline-start" /> : <RefreshCw aria-hidden="true" data-icon="inline-start" />}
      {stage === 'complete' ? 'Run simulation again' : inProgress ? 'Simulating…' : 'Run local simulation'}
    </Button>
  );
}

export function AutomatedRepairSimulationPanel({ stage, caseRefs }: { stage: LocalSimulationStage; caseRefs: string[] }) {
  if (stage === 'idle') return null;
  return (
    <section className="rounded-[var(--rounded-lg)] border border-[var(--chart-4)]/30 bg-[var(--surface-card)]" aria-label="Local repair simulation" data-testid="local-repair-simulation">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
        <div><h2 className="text-base font-semibold text-[var(--foreground)]">Local simulation</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">{caseRefs.length} selected failure{caseRefs.length === 1 ? '' : 's'} · {caseRefs.join(', ')}</p></div>
        <Badge variant="outline">Demo only</Badge>
      </div>
      <div className="p-4 sm:p-5">
        <p className="mb-3 text-xs text-[var(--muted-foreground)]">This previews the job stages in your browser. It does not call GitHub, Codex CLI, or the repair API, and it creates no patch.</p>
        <p role="status" data-testid="local-simulation-status" className="mb-3 text-xs text-[var(--foreground)]">
          {stage === 'complete' ? 'Local simulation complete. No repair job was created.' : `Local simulation ${stage}…`}
        </p>
        <ol className="flex flex-col gap-2" aria-live="polite">
          {LOCAL_SIMULATION_STAGES.map((currentStage) => {
            const stageIndex = LOCAL_SIMULATION_STAGES.indexOf(currentStage);
            const activeIndex = LOCAL_SIMULATION_STAGES.indexOf(stage as Exclude<LocalSimulationStage, 'idle'>);
            const done = stageIndex < activeIndex || stage === 'complete';
            const current = currentStage === stage;
            return <li key={currentStage} className="flex items-center gap-2 text-xs">
              {done ? <Check aria-hidden="true" className="size-3.5 text-[var(--success-ink)]" /> : current ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin text-[var(--accent)]" /> : <CircleDot aria-hidden="true" className="size-3.5 text-[var(--muted-foreground)]" />}
              <span className={current || done ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'}>{LOCAL_SIMULATION_LABELS[currentStage]}</span>
            </li>;
          })}
        </ol>
      </div>
    </section>
  );
}
