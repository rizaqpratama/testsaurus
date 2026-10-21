'use client';

import type { AutomationRepairJob } from '@/lib/api/automation-repairs';
import { REPAIR_PRICING_SOURCES, summarizeRepairUsage } from '@/lib/repair-usage';
import { RepairDisclosure } from './RepairDisclosure';

const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2 }).format(value);
const tokens = (value: number) => new Intl.NumberFormat().format(value);
const modelName = (value: string) => value.replace(/^composer-2\.5$/i, 'Composer 2.5').replace(/^gpt-/i, 'GPT-').replace(/-luna(?=-|$)/, ' Luna').replace(/-codex(?=-|$)/, ' Codex');
const effortName = (value: string) => value === 'xhigh' ? 'Extra high' : value.charAt(0).toUpperCase() + value.slice(1);

export function AutomatedRepairUsage({ job }: { job: AutomationRepairJob }) {
  const usage = summarizeRepairUsage(job);
  const pending = job.status === 'queued' || job.status === 'running';
  const openCode = job.attempts?.some(attempt=>attempt.runtimeMetadata?.harness==='opencode');
  if (!usage.rows.length) {
    const requestedModels = (job.attempts ?? []).flatMap((attempt) => attempt.runtimeMetadata?.requestedModel
      ? [{ attempt: attempt.attemptNumber, model: attempt.runtimeMetadata.requestedModel }] : []);
    if (!pending && !usage.hasCursor && !requestedModels.length) return null;
    return <div className="space-y-1 text-xs text-[var(--muted-foreground)]">
      <p role="status">{pending ? 'Token usage will be shown when available…' : openCode ? 'Token usage and cost are unavailable for this OpenCode investigation.' : usage.hasCursor ? 'Token usage and cost are unavailable for this Cursor investigation.' : 'Token usage and cost are unavailable for this investigation.'}</p>
      {requestedModels.map(({ attempt, model }) => <p key={attempt}>Attempt {attempt} · Requested model: {modelName(model)} · Confirmed model unavailable</p>)}
    </div>;
  }
  const sources = [...new Set(usage.rows.map((row) => row.source))];
  return <section aria-label="Usage and estimated cost" className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-4">
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <div><dt className="text-xs text-[var(--muted-foreground)]">{usage.incomplete || pending ? 'Partial estimated cost' : 'Estimated cost'}</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-[var(--foreground)]">{usage.usd === null ? 'Unavailable' : money(usage.usd)}</dd></div>
      <div><dt className="text-xs text-[var(--muted-foreground)]">Input tokens</dt><dd className="mt-1 text-sm tabular-nums text-[var(--foreground)]">{tokens(usage.inputTokens)}</dd></div>
      <div><dt className="text-xs text-[var(--muted-foreground)]">Cached input</dt><dd className="mt-1 text-sm tabular-nums text-[var(--foreground)]">{tokens(usage.cachedInputTokens)}</dd></div>
      <div><dt className="text-xs text-[var(--muted-foreground)]">Output tokens</dt><dd className="mt-1 text-sm tabular-nums text-[var(--foreground)]">{tokens(usage.outputTokens)}</dd></div>
    </dl>
    <p className="mt-3 text-xs leading-relaxed text-[var(--muted-foreground)]">Estimated from recorded token usage and published model rates. Includes classification, patch generation, and worker retries. Cached and cache-write tokens are part of input; this is not your account bill. Recorded usage is {openCode ? 'provider-reported' : 'CLI-reported'} and may not cover every internal retry.</p>
    {(usage.incomplete || pending) && <p className="mt-2 text-xs text-[var(--muted-foreground)]">This estimate covers only recorded usage with known pricing. Other phases or attempts may have unavailable usage or cost.</p>}
    <div className="mt-3"><RepairDisclosure title="Cost breakdown" count={usage.rows.length}>
      <ul className="space-y-3">{usage.rows.map((row) => <li key={row.executionId ?? `${row.attempt}-${row.phase}`} className="text-xs text-[var(--muted-foreground)]">
        <div className="flex flex-wrap justify-between gap-2"><span className="font-medium text-[var(--foreground)]">Attempt {row.attempt} · {row.phase === 'triage' ? 'Classify failures' : 'Prepare fix'}</span><span className="tabular-nums text-[var(--foreground)]">{row.usd === null ? 'Cost unavailable' : `Estimated ${money(row.usd)}`}</span></div>
        <p className="mt-1">Input: {tokens(row.usage.inputTokens)} · Cached: {tokens(row.usage.cachedInputTokens)} · Output: {tokens(row.usage.outputTokens)} tokens{row.usage.cacheWriteTokens === undefined ? '' : ` · Cache writes: ${tokens(row.usage.cacheWriteTokens)}`}</p>
        {row.provider && <p className="mt-1">OpenCode · {row.provider === 'google' ? 'Google Gemini' : row.provider === 'deepseek' ? 'DeepSeek' : row.provider === 'opencode' ? 'OpenCode Free' : 'Cursor'} · {row.executionStatus}</p>}
        <p className="mt-2 font-medium text-[var(--foreground)]">{modelName(row.usage.model ?? row.pricingModel)}{row.usage.modelUncertain ? ' · batch models differ or are unknown' : row.usage.reasoningEffort ? ` · ${effortName(row.usage.reasoningEffort)} reasoning` : ''}</p>
        <p className="mt-1">{row.usd === null
          ? row.unpricedCacheWrite
            ? `Cost unavailable: ${tokens(row.unpricedCacheWrite)} cache-write tokens have no established Composer rate.`
            : row.usage.modelUncertain ? 'Cost unavailable: batch models differ or are unknown; no single rate applies.'
              : row.usage.model ? `Cost unavailable: no verified rate for ${modelName(row.usage.model)} in this estimate.`
                : 'Cost unavailable: the reported model is unknown.'
          : <>{row.reference ? `Estimate uses ${modelName(row.pricingModel)} reference rates` : 'Estimated at published model rates'}{row.longContext ? ' · Long context' : ''} · As of {REPAIR_PRICING_SOURCES[row.source].asOf}</>}</p>
      </li>)}</ul>
      <p className="mt-3 text-xs leading-relaxed text-[var(--muted-foreground)]">Estimates exclude infrastructure costs and models or modes without published rates here (for example Composer Fast). Recorded usage is {openCode ? 'provider-reported' : 'CLI-reported'} and may not cover every subagent or retry.</p>
      <p className="mt-2 text-xs text-[var(--muted-foreground)]">{sources.map((key, index) => <span key={key}>{index ? ' · ' : ''}<a href={REPAIR_PRICING_SOURCES[key].link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{REPAIR_PRICING_SOURCES[key].label}</a></span>)}</p>
    </RepairDisclosure></div>
  </section>;
}
