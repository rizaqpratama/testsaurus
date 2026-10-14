import type { AutomationRepairJobView, AutomationRepairTokenUsage } from '@testsaurus/shared';

// Standard USD API-equivalent rates per 1M tokens, verified 2026-10-14.
// Reference estimates do not represent charges against a ChatGPT subscription.
const PRICES: Record<string, { input: number; cached: number; output: number; longContext?: number }> = {
  'gpt-6-luna': { input: 0.1, cached: 0.01, output: 0.5, longContext: 272_000 },
  'gpt-5.5': { input: 5, cached: 0.5, output: 30, longContext: 272_000 },
  'gpt-5.4': { input: 2.5, cached: 0.25, output: 15, longContext: 272_000 },
  'gpt-5.3-codex': { input: 1.75, cached: 0.175, output: 14 },
};

export function estimateRepairTokens(usage: AutomationRepairTokenUsage) {
  const model = Object.keys(PRICES).find((name) => usage.model === name || (usage.model?.startsWith(`${name}-`) && /^\d{4}-\d{2}-\d{2}$/.test(usage.model.slice(name.length + 1))));
  const pricingModel = model ?? 'gpt-5.5';
  const rates = PRICES[pricingModel];
  const longContext = Boolean(rates.longContext && (usage.maxContextTokens ?? 0) > rates.longContext);
  const inputMultiplier = longContext ? 2 : 1;
  const outputMultiplier = longContext ? 1.5 : 1;
  const usd = ((usage.inputTokens - usage.cachedInputTokens) * rates.input * inputMultiplier
    + usage.cachedInputTokens * rates.cached * inputMultiplier + usage.outputTokens * rates.output * outputMultiplier) / 1_000_000;
  return { usd, pricingModel, reference: !model, longContext };
}

export function summarizeRepairUsage(job: AutomationRepairJobView) {
  // Attempt snapshots are authoritative. Never add the job's duplicate latest result.
  const attempts = job.attempts?.length ? job.attempts : [{ attemptNumber: job.attemptCount || 1, result: job.result }];
  const rows: Array<{ attempt: number; phase: string; usage: AutomationRepairTokenUsage; usd: number; pricingModel: string; reference: boolean; longContext: boolean }> = [];
  let incomplete = false;
  for (const attempt of attempts) {
    const usage = attempt.result?.usage;
    if (!usage || Object.keys(usage).length === 0) { incomplete = true; continue; }
    for (const [phase, tokens] of Object.entries(usage)) {
      if (!tokens) { incomplete = true; continue; }
      rows.push({ attempt: attempt.attemptNumber, phase, usage: tokens, ...estimateRepairTokens(tokens) });
    }
  }
  return {
    rows, incomplete,
    inputTokens: rows.reduce((sum, row) => sum + row.usage.inputTokens, 0),
    cachedInputTokens: rows.reduce((sum, row) => sum + row.usage.cachedInputTokens, 0),
    outputTokens: rows.reduce((sum, row) => sum + row.usage.outputTokens, 0),
    usd: rows.reduce((sum, row) => sum + row.usd, 0),
  };
}
