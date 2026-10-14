'use client';

import type { AutomationRepairJob } from '@/lib/api/automation-repairs';
import { summarizeRepairUsage } from '@/lib/repair-usage';
import { RepairDisclosure } from './RepairDisclosure';

const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2 }).format(value);
const tokens = (value: number) => new Intl.NumberFormat().format(value);
const modelName = (value: string) => value.replace(/^gpt-/i, 'GPT-').replace(/-luna(?=-|$)/, ' Luna').replace(/-codex(?=-|$)/, ' Codex');
const effortName = (value: string) => value === 'xhigh' ? 'Extra high' : value.charAt(0).toUpperCase() + value.slice(1);

export function AutomatedRepairUsage({ job }: { job: AutomationRepairJob }) {
  const usage = summarizeRepairUsage(job);
  const pending = job.status === 'queued' || job.status === 'running';
  if (!usage.rows.length) return pending ? <p role="status" className="text-xs text-[var(--muted-foreground)]">Collecting token usage and cost estimate…</p> : null;
  return <section aria-label="Usage and estimated cost" className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-4">
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <div><dt className="text-xs text-[var(--muted-foreground)]">{usage.incomplete || pending ? 'Partial estimated cost' : 'Estimated cost'}</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-[var(--foreground)]">{money(usage.usd)}</dd></div>
      <div><dt className="text-xs text-[var(--muted-foreground)]">Input tokens</dt><dd className="mt-1 text-sm tabular-nums text-[var(--foreground)]">{tokens(usage.inputTokens)}</dd></div>
      <div><dt className="text-xs text-[var(--muted-foreground)]">Cached input</dt><dd className="mt-1 text-sm tabular-nums text-[var(--foreground)]">{tokens(usage.cachedInputTokens)}</dd></div>
      <div><dt className="text-xs text-[var(--muted-foreground)]">Output tokens</dt><dd className="mt-1 text-sm tabular-nums text-[var(--foreground)]">{tokens(usage.outputTokens)}</dd></div>
    </dl>
    <p className="mt-3 text-xs leading-relaxed text-[var(--muted-foreground)]">Estimated from recorded token usage and published model rates. Includes classification, patch generation, and worker retries. Cached tokens are part of input; this is not your account bill.</p>
    {(usage.incomplete || pending) && <p className="mt-2 text-xs text-[var(--muted-foreground)]">This estimate covers the usage captured so far; other phases or attempts may add to the total.</p>}
    <div className="mt-3"><RepairDisclosure title="Cost breakdown" count={usage.rows.length}>
      <ul className="space-y-3">{usage.rows.map((row) => <li key={`${row.attempt}-${row.phase}`} className="text-xs text-[var(--muted-foreground)]">
        <div className="flex flex-wrap justify-between gap-2"><span className="font-medium text-[var(--foreground)]">Attempt {row.attempt} · {row.phase === 'triage' ? 'Classify failures' : 'Prepare fix'}</span><span className="tabular-nums text-[var(--foreground)]">Estimated {money(row.usd)}</span></div>
        <p className="mt-1">Input: {tokens(row.usage.inputTokens)} · Cached: {tokens(row.usage.cachedInputTokens)} · Output: {tokens(row.usage.outputTokens)} tokens</p>
        <p className="mt-2 font-medium text-[var(--foreground)]">{modelName(row.usage.model ?? row.pricingModel)}{row.usage.reasoningEffort ? ` · ${effortName(row.usage.reasoningEffort)} reasoning` : ''}</p>
        <p className="mt-1">{row.reference ? `Estimate uses ${modelName(row.pricingModel)} reference rates` : 'Estimated at published model rates'}{row.longContext ? ' · Long context' : ''} · Pricing as of 14 Oct 2026</p>
      </li>)}</ul>
      <p className="mt-3 text-xs leading-relaxed text-[var(--muted-foreground)]">Estimate excludes cache-write charges, speed-mode premiums, tools, and infrastructure costs. <a href="https://developers.openai.com/api/docs/pricing" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">OpenAI pricing</a></p>
    </RepairDisclosure></div>
  </section>;
}
