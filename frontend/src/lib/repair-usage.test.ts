import { describe, expect, it } from 'vitest';
import type { AutomationRepairJobView } from '@testsaurus/shared';
import { estimateRepairTokens, summarizeRepairUsage } from './repair-usage';

describe('repair cost estimate', () => {
  it('prices GPT-6 Luna without falling back to GPT-5.5 reference rates', () => {
    const estimate = estimateRepairTokens({ inputTokens: 1_000_000, cachedInputTokens: 800_000, outputTokens: 100_000, model: 'gpt-6-luna', maxContextTokens: 50_000 });
    expect(estimate).toMatchObject({ reference: false, pricingModel: 'gpt-6-luna' });
    expect(estimate.usd).toBeCloseTo(0.078);
  });
  it('uses cached pricing for the cached subset and retains long-context adjustments', () => {
    const usage = { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 100, model: 'gpt-5.5' };
    expect(estimateRepairTokens(usage).usd).toBeCloseTo(0.0044);
    expect(estimateRepairTokens({ ...usage, maxContextTokens: 300_000 }).usd).toBeCloseTo(0.0073);
    expect(estimateRepairTokens({ ...usage, inputTokens: 1_000_000, maxContextTokens: 50_000 }).longContext).toBe(false);
  });
  it('includes previous attempts without adding the duplicate job result', () => {
    const phase = { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 100, model: 'gpt-5.5' };
    const job = { result: { usage: { triage: phase, repair: phase } }, attempts: [
      { attemptNumber: 1, result: { usage: { triage: phase } } },
      { attemptNumber: 2, result: { usage: { triage: phase, repair: phase } } },
    ] } as AutomationRepairJobView;
    const total = summarizeRepairUsage(job);
    expect(total.inputTokens).toBe(3000);
    expect(total.outputTokens).toBe(300);
    expect(total.cachedInputTokens).toBe(2400);
    expect(total.usd).toBeCloseTo(0.0132);
    expect(total.incomplete).toBe(false);
  });
  it('labels missing attempts or interrupted phases as partial, and never guesses missing token counts', () => {
    const phase = { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100, model: 'gpt-5.5' };
    const result = summarizeRepairUsage({ attempts: [{ attemptNumber: 1, result: null }, { attemptNumber: 2, result: { usage: { triage: phase, repair: null } } }] } as AutomationRepairJobView);
    expect(result.incomplete).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(summarizeRepairUsage({ result: null } as AutomationRepairJobView).rows).toHaveLength(0);
  });
  it('marks an unknown model as reference pricing rather than claiming it is the actual model', () => {
    expect(estimateRepairTokens({ inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100, model: 'other-model' })).toMatchObject({ reference: true, pricingModel: 'gpt-5.5' });
  });
});
