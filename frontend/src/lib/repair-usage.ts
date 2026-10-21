import type { AutomationRepairJobView, AutomationRepairTokenUsage } from '@testsaurus/shared';

// Published USD API-equivalent rates per 1M tokens. These are reference
// estimates only; they do not represent charges against an account
// subscription or funded allowance.
// - Composer 2.5 (Cursor) verified 2026-10-19.
// - Historical coding-agent model rates verified 2026-10-14 and retained so
//   older attempts keep a meaningful estimate; new attempts never use them.
export const REPAIR_PRICING_SOURCES = {
  openai: { label: 'OpenAI pricing', link: 'https://developers.openai.com/api/docs/pricing', asOf: '14 Oct 2026' },
  cursor: { label: 'Cursor pricing', link: 'https://cursor.com/docs/models-and-pricing', asOf: '19 Oct 2026' },
  google: { label: 'Gemini pricing', link: 'https://ai.google.dev/gemini-api/docs/pricing', asOf: 'Model rates not configured' },
  opencode: { label: 'OpenCode free models', link: 'https://opencode.ai/v2/docs/console/models/', asOf: '21 Oct 2026' },
  deepseek: { label: 'DeepSeek pricing', link: 'https://api-docs.deepseek.com/quick_start/pricing', asOf: 'Model rates not configured' },
} as const;

export type AgentPricingSource = keyof typeof REPAIR_PRICING_SOURCES;

/** Published rates for one exact model identifier. */
type AgentModelRates = {
  source: AgentPricingSource;
  input: number;
  cached: number;
  output: number;
  longContext?: { threshold: number; inputFactor: number; outputFactor: number };
  /** null: the provider publishes no cache-write rate for this model. */
  cacheWriteRate?: number | null;
};

const MODEL_RATES: Record<string, AgentModelRates> = {
  'composer-2.5': { source: 'cursor', input: 0.5, cached: 0.2, output: 2.5, cacheWriteRate: null },
  'gpt-6-luna': { source: 'openai', input: 0.1, cached: 0.01, output: 0.5, longContext: { threshold: 272_000, inputFactor: 2, outputFactor: 1.5 } },
  'gpt-5.5': { source: 'openai', input: 5, cached: 0.5, output: 30, longContext: { threshold: 272_000, inputFactor: 2, outputFactor: 1.5 } },
  'gpt-5.4': { source: 'openai', input: 2.5, cached: 0.25, output: 15, longContext: { threshold: 272_000, inputFactor: 2, outputFactor: 1.5 } },
  'gpt-5.3-codex': { source: 'openai', input: 1.75, cached: 0.175, output: 14 },
};

// Fast variants miss this table on purpose: they are a separate model and rate
// schedule, and unverified identifiers are never priced by similarity.
const COMPOSER_ALIASES: Record<string, string> = {
  'composer-2.5': 'composer-2.5',
  'composer 2.5': 'composer-2.5',
};

// Legacy records may carry a dated model suffix, e.g. gpt-5.5-2026-03-01.
const modelKey = (model: string) => COMPOSER_ALIASES[model.toLowerCase()]
  ?? Object.keys(MODEL_RATES).find((name) => model === name
    || (model.startsWith(`${name}-`) && /^\d{4}-\d{2}-\d{2}$/.test(model.slice(name.length + 1))));

export type RepairUsageEstimate = {
  usd: number | null;
  pricingModel: string;
  reference: boolean;
  longContext: boolean;
  source: AgentPricingSource;
  /** Cache-write tokens recorded without an established rate; cost stays unpriced. */
  unpricedCacheWrite?: number;
};

const AGENT_SOURCES: Record<'cursor' | 'codex' | 'google' | 'deepseek' | 'opencode', AgentPricingSource> = { cursor: 'cursor', codex: 'openai', google: 'google', deepseek: 'deepseek', opencode:'opencode' };

const unpriced = (usage: AutomationRepairTokenUsage, source: AgentPricingSource): RepairUsageEstimate => ({
  usd: null, pricingModel: usage.model ?? 'Unknown model', reference: false, longContext: false, source,
});

export function estimateRepairTokens(usage: AutomationRepairTokenUsage, agentProvider?: 'cursor' | 'codex' | 'google' | 'deepseek' | 'opencode'): RepairUsageEstimate {
  const model = usage.model ?? '';
  const key = modelKey(model);
  const rates = key === undefined ? undefined : MODEL_RATES[key];
  // Terminal provenance survives even when attempt metadata was not retained.
  const agentSource = usage.accounting?.source === 'cursor_terminal'
    ? 'cursor' : agentProvider === undefined ? undefined : AGENT_SOURCES[agentProvider];
  const source = agentSource ?? rates?.source ?? (/^composer/i.test(model) ? 'cursor' : 'openai');
  if (agentSource==='opencode') return model==='deepseek-v4.1-flash-free' && !usage.modelUncertain
    ? {usd:0,pricingModel:model,reference:false,longContext:false,source:'opencode'} : unpriced(usage,'opencode');
  if (agentSource === 'google' || agentSource === 'deepseek') return unpriced(usage,agentSource);
  // Aggregation that saw differing models must not price with any single rate,
  // and no agent inherits another agent's published rates.
  if (usage.modelUncertain || (agentSource !== undefined && rates !== undefined && agentSource !== rates.source)) {
    return unpriced(usage, source);
  }
  if (rates === undefined && (agentSource === 'cursor' || (agentSource === undefined && /^composer/i.test(model)))) {
    // Unverified Cursor-side models get no invented pricing; legacy attempts
    // with unlisted models keep the published reference-rate fallback.
    return unpriced(usage, source);
  }
  if (rates === undefined) {
    return { ...referenceEstimate(usage), source };
  }
  return pricedEstimate(usage, key!, rates, source);
}

/** Pricing from the known rate table for one exact reported model. */
function pricedEstimate(
  usage: AutomationRepairTokenUsage,
  pricingModel: string,
  rates: AgentModelRates,
  source: AgentPricingSource,
): RepairUsageEstimate {
  const cacheWrite = usage.cacheWriteTokens;
  const requiresWrite = rates.cacheWriteRate === null || usage.accounting?.source === 'cursor_terminal';
  if (requiresWrite) {
    // The pinned terminal converts upstream input to fresh input by
    // subtracting cache reads and writes; a missing counter cannot be
    // fabricated into zero, so the inclusive input stays unknown.
    if (typeof cacheWrite !== 'number' || !Number.isSafeInteger(cacheWrite) || cacheWrite < 0) {
      return unpriced(usage, source);
    }
  }
  const write = typeof cacheWrite === 'number' && Number.isSafeInteger(cacheWrite) && cacheWrite >= 0 ? cacheWrite : 0;
  const freshInput = usage.inputTokens - usage.cachedInputTokens - write;
  if (freshInput < 0) return unpriced(usage, source);
  if (write > 0 && typeof rates.cacheWriteRate !== 'number') {
    return { usd: null, pricingModel: usage.model ?? pricingModel, reference: false, longContext: false,
      source, unpricedCacheWrite: write };
  }
  const context = rates.longContext !== undefined && (usage.maxContextTokens ?? 0) > rates.longContext.threshold
    ? rates.longContext : undefined;
  const usd = (freshInput * rates.input * (context?.inputFactor ?? 1)
    + usage.cachedInputTokens * rates.cached * (context?.inputFactor ?? 1)
    + usage.outputTokens * rates.output * (context?.outputFactor ?? 1)) / 1_000_000;
  return { usd, pricingModel: usage.model ?? pricingModel, reference: false, longContext: context !== undefined, source };
}

/** Reference pricing for records whose model is not in the rate table. */
function referenceEstimate(usage: AutomationRepairTokenUsage): RepairUsageEstimate {
  const rates = MODEL_RATES['gpt-5.5'];
  const context = rates.longContext !== undefined && (usage.maxContextTokens ?? 0) > rates.longContext.threshold
    ? rates.longContext : undefined;
  const usd = ((usage.inputTokens - usage.cachedInputTokens) * rates.input * (context?.inputFactor ?? 1)
    + usage.cachedInputTokens * rates.cached * (context?.inputFactor ?? 1)
    + usage.outputTokens * rates.output * (context?.outputFactor ?? 1)) / 1_000_000;
  return { usd, pricingModel: 'gpt-5.5', reference: true, longContext: context !== undefined, source: rates.source };
}

export type RepairUsageRow = {
  attempt: number;
  phase: string;
  usage: AutomationRepairTokenUsage;
  executionId?: string;
  provider?: 'cursor' | 'google' | 'deepseek' | 'opencode';
  executionStatus?: string;
} & RepairUsageEstimate;

export function summarizeRepairUsage(job: AutomationRepairJobView) {
  // Attempt snapshots are authoritative. Never add the job's duplicate latest result.
  const attempts = job.attempts?.length ? job.attempts : [{ attemptNumber: job.attemptCount || 1, result: job.result, runtimeMetadata: null }];
  const rows: RepairUsageRow[] = [];
  let incomplete = false;
  const hasCursor = attempts.some((attempt) => attempt.runtimeMetadata?.agentProvider === 'cursor'
    || attempt.runtimeMetadata?.primaryProvider === 'cursor'
    || Boolean(attempt.runtimeMetadata?.cursorVersion)
    || Object.values(attempt.result?.usage ?? {}).some((tokens) => tokens?.accounting?.source === 'cursor_terminal'));
  for (const attempt of attempts) {
    const executions=attempt.runtimeMetadata?.executions;
    if (attempt.runtimeMetadata?.harness==='opencode') {
      if (!executions?.length) incomplete=true;
      const seen=new Set<string>();
      for (const execution of executions ?? []) {
        if (seen.has(execution.id)) continue;
        seen.add(execution.id);
        if (!execution.usage) { incomplete=true;continue; }
        const cost=estimateRepairTokens(execution.usage,execution.provider);
        incomplete=true; // Provider counters never claim full invoice coverage.
        rows.push({attempt:attempt.attemptNumber,phase:execution.phase,usage:execution.usage,...cost,
          executionId:execution.id,provider:execution.provider,executionStatus:execution.status});
      }
      continue; // Checkpoint totals duplicate the execution ledger.
    }
    const usage = attempt.result?.usage;
    if (!usage || Object.keys(usage).length === 0) { incomplete = true; continue; }
    for (const [phase, tokens] of Object.entries(usage)) {
      if (!tokens) { incomplete = true; continue; }
      const cost = estimateRepairTokens(tokens, attempt.runtimeMetadata?.agentProvider ?? (attempt.runtimeMetadata?.cursorVersion ? 'cursor' : undefined));
      // Terminal accounting covers only the counters public output reports;
      // aggregated totals may also mix unmeasured batches.
      if (tokens.accounting?.coverage) incomplete = true;
      if (cost.usd === null) incomplete = true;
      rows.push({ attempt: attempt.attemptNumber, phase, usage: tokens, ...cost });
    }
  }
  return {
    rows, incomplete, hasCursor,
    inputTokens: rows.reduce((sum, row) => sum + row.usage.inputTokens, 0),
    cachedInputTokens: rows.reduce((sum, row) => sum + row.usage.cachedInputTokens, 0),
    outputTokens: rows.reduce((sum, row) => sum + row.usage.outputTokens, 0),
    usd: rows.some((row) => row.usd !== null) ? rows.reduce((sum, row) => sum + (row.usd ?? 0), 0) : null,
  };
}
