'use client';

import type { AutomationRepairTriage } from '@testsaurus/shared';
import { Badge } from '@/components/ui/Badge';
import { RepairDisclosure } from './RepairDisclosure';

const CAUSES: Record<AutomationRepairTriage['cause'], string> = {
  automation_defect: 'Automation defect', api_or_application: 'API or application flow',
  environment: 'Environment', test_data: 'Test data or setup', unknown: 'Unknown',
};
const REPEATABILITY: Record<AutomationRepairTriage['repeatability'], string> = {
  suspected_intermittent: 'Suspected intermittent failure', consistent_failure: 'Evidence suggests a consistent failure', unknown: 'Not established',
};
const ACTIONS: Record<AutomationRepairTriage['action'], string> = {
  already_fixed: 'Already fixed in the selected baseline', retry: 'Retry recommended', repair: 'Automation repair recommended', investigate: 'Further investigation recommended', insufficient_evidence: 'More evidence needed',
};

export function AutomatedRepairTriage({ triage }: { triage: AutomationRepairTriage }) {
  return <section aria-label="Failure classification" className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-[var(--foreground)]">Failure classification</h3><Badge variant="outline">{ACTIONS[triage.action]}</Badge></div>
    <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
      <div><dt className="text-[var(--muted-foreground)]">Suspected cause</dt><dd className="mt-1 text-[var(--foreground)]">{CAUSES[triage.cause]}</dd></div>
      <div><dt className="text-[var(--muted-foreground)]">Repeatability</dt><dd className="mt-1 text-[var(--foreground)]">{REPEATABILITY[triage.repeatability]}</dd></div>
      <div><dt className="text-[var(--muted-foreground)]">Selected baseline</dt><dd className="mt-1 text-[var(--foreground)]">{triage.baselineState === 'defect_present' ? 'Defect remains in source' : triage.baselineState === 'already_fixed' ? 'Source fix already present' : 'Not established'}</dd></div>
      <div><dt className="text-[var(--muted-foreground)]">Agent confidence</dt><dd className="mt-1 capitalize text-[var(--foreground)]">{triage.confidence}</dd></div>
    </dl>
    <p className="mt-3 line-clamp-3 break-words text-sm leading-relaxed text-[var(--foreground)]">{triage.reasoning}</p>
    <div className="mt-3">
      <RepairDisclosure title="Analysis and evidence" count={triage.evidence.length}>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--foreground)]">{triage.reasoning}</p>
        {triage.evidence.length > 0 && <div className="mt-4"><h4 className="text-xs font-semibold text-[var(--foreground)]">Supporting evidence</h4><ul className="mt-2 list-inside list-disc space-y-2 break-words text-xs leading-relaxed text-[var(--muted-foreground)]">{triage.evidence.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
        {triage.limitations.length > 0 && <div className="mt-4"><h4 className="text-xs font-semibold text-[var(--foreground)]">Limitations</h4><ul className="mt-2 list-inside list-disc space-y-2 break-words text-xs leading-relaxed text-[var(--muted-foreground)]">{triage.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
      </RepairDisclosure>
    </div>
    {triage.action === 'retry' && <p role="status" className="mt-3 text-xs text-[var(--muted-foreground)]">Recommendation only. No scenario rerun or retry has been started, and the original failure remains recorded.</p>}
  </section>;
}
