import { describe, expect, it } from 'vitest';
import type { AutomationRepairJobView, AutomationRepairTokenUsage } from '@testsaurus/shared';
import { estimateRepairTokens, summarizeRepairUsage, type RepairUsageEstimate } from './repair-usage';

describe('repair cost estimate', () => {
  it('prices only the exact OpenCode free model as free and keeps direct API usage separate',()=>{
    const usage={inputTokens:100,cachedInputTokens:40,outputTokens:20,model:'deepseek-v4.1-flash-free'};
    expect(estimateRepairTokens(usage,'opencode')).toMatchObject({usd:0,source:'opencode',reference:false});
    expect(estimateRepairTokens({...usage,model:'deepseek-v4.1-flash'},'opencode')).toMatchObject({usd:null});
    expect(estimateRepairTokens({...usage,model:'deepseek-flash'},'deepseek')).toMatchObject({usd:null,source:'deepseek'});
    expect(estimateRepairTokens({...usage,modelUncertain:true},'opencode')).toMatchObject({usd:null});
  });
  it('uses the execution ledger once and never prices Gemini with a legacy reference model',()=>{
    const usage={inputTokens:50,cachedInputTokens:20,cacheWriteTokens:0,outputTokens:5,model:'composer-2.5'};
    const execution={id:'first',phase:'triage',batch:0,sequence:1,provider:'cursor',requestedModel:'composer-2.5',status:'failed',
      startedAt:'2026-10-20T00:00:00Z',usage};
    const job={attempts:[{attemptNumber:1,runtimeMetadata:{harness:'opencode',primaryProvider:'cursor',executions:[
      execution,execution,{...execution,id:'second',provider:'google',status:'completed',usage:{...usage,model:'gemini-fixture'}},
      {...execution,id:'third',usage:null,status:'interrupted'}]},result:{usage:{triage:usage}}}]} as AutomationRepairJobView;
    const result=summarizeRepairUsage(job);
    expect(result.rows).toHaveLength(2);expect(result.inputTokens).toBe(100);expect(result.incomplete).toBe(true);
    expect(result.rows[1]).toMatchObject({usd:null,source:'google',reference:false});
    expect(estimateRepairTokens({...usage,model:'unknown-gemini'},'google')).toMatchObject({usd:null,source:'google',reference:false});
  });
  // Live read-only API-key probe recorded 2026-10-19 (inclusive input 18,025).
  const probeFields = { inputTokens: 18_025, cachedInputTokens: 12_511, outputTokens: 123, cacheWriteTokens: 0 };
  it('prices legacy model rates without falling back to unrelated reference rates', () => {
    const estimate = estimateRepairTokens({ inputTokens: 1_000_000, cachedInputTokens: 800_000, outputTokens: 100_000, model: 'gpt-6-luna', maxContextTokens: 50_000 });
    expect(estimate).toMatchObject({ reference: false, pricingModel: 'gpt-6-luna', source: 'openai' });
    expect(estimate.usd).toBeCloseTo(0.078);
  });
  it('uses cached pricing for the cached subset and retains long-context adjustments', () => {
    const usage = { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 100, model: 'gpt-5.5' };
    expect(estimateRepairTokens(usage).usd).toBeCloseTo(0.0044);
    expect(estimateRepairTokens({ ...usage, maxContextTokens: 300_000 }).usd).toBeCloseTo(0.0073);
    expect(estimateRepairTokens({ ...usage, inputTokens: 1_000_000, maxContextTokens: 50_000 }).longContext).toBe(false);
  });
  it('prices the live Composer 2.5 probe with Cursor rates and links Cursor pricing', () => {
    const estimate = estimateRepairTokens({ ...probeFields, model: 'composer-2.5' }, 'cursor');
    expect(estimate.usd).toBeCloseTo(0.0055667, 10);
    expect(estimate).toMatchObject({ pricingModel: 'composer-2.5', reference: false, longContext: false, source: 'cursor' });
    expect(estimateRepairTokens({ ...probeFields, model: 'Composer 2.5' }, undefined).source).toBe('cursor');
    expect(estimateRepairTokens({ ...probeFields, model: 'Composer 2.5' }, undefined).usd).toBeCloseTo(0.0055667, 10);
  });
  it('keeps unverified Composer variants, missing cache writes, and mixed models unpriced', () => {
    const unpriced: Partial<RepairUsageEstimate> = { usd: null, source: 'cursor' };
    for (const usage of [
      { ...probeFields, model: 'composer-2.5-fast' },
      { ...probeFields, cacheWriteTokens: 90 },
      { ...probeFields, model: 'some-account-model' },
      { ...probeFields, modelUncertain: true },
      { ...probeFields, cacheWriteTokens: undefined },
      { ...probeFields, model: undefined },
    ] as AutomationRepairTokenUsage[]) {
      expect(estimateRepairTokens(usage, 'cursor')).toMatchObject(unpriced);
    }
    expect(estimateRepairTokens({ ...probeFields, cacheWriteTokens: 90, model: 'composer-2.5' }, 'cursor').unpricedCacheWrite).toBe(90);
  });
  it('never prices a call with another agent\'s rates', () => {
    expect(estimateRepairTokens({ ...probeFields, model: 'gpt-5.5' }, 'cursor').usd).toBeNull();
    expect(estimateRepairTokens({ ...probeFields, model: 'composer-2.5' }, 'codex').usd).toBeNull();
    expect(estimateRepairTokens({ ...probeFields, model: 'gpt-5.5' }, 'codex').source).toBe('openai');
  });
  it('marks an unknown legacy model as reference pricing rather than claiming it is the actual model', () => {
    expect(estimateRepairTokens({ inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100, model: 'other-model' })).toMatchObject({ reference: true, pricingModel: 'gpt-5.5', source: 'openai' });
  });
  it('uses Cursor terminal provenance when attempt metadata is missing or conflicting', () => {
    const accounting = { source: 'cursor_terminal', coverage: 'partial' } as const;
    for (const model of [undefined, 'account-model', 'gpt-5.5']) {
      const usage = { ...probeFields, model, accounting };
      expect(estimateRepairTokens(usage)).toMatchObject({ usd: null, reference: false, source: 'cursor' });
      expect(estimateRepairTokens(usage, 'codex')).toMatchObject({ usd: null, source: 'cursor' });
      for (const attempts of [undefined, []]) {
        const total = summarizeRepairUsage({ attemptCount: 1, attempts, result: { usage: { triage: usage } } } as AutomationRepairJobView);
        expect(total).toMatchObject({ hasCursor: true, incomplete: true, usd: null });
        expect(total.rows[0]).toMatchObject({ usd: null, source: 'cursor', reference: false });
      }
    }
    expect(estimateRepairTokens({ ...probeFields, model: 'composer-2.5', accounting }).usd).toBeCloseTo(0.0055667, 10);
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
  it('keeps Cursor terminal accounting explicitly partial and only prices verified Composer calls', () => {
    const total = summarizeRepairUsage({ attempts: [{
      attemptNumber: 1,
      runtimeMetadata: { agentProvider: 'cursor', requestedModel: 'composer-2.5' },
      result: { usage: { triage: { ...probeFields, model: 'composer-2.5', accounting: { source: 'cursor_terminal', coverage: 'partial' } } } },
    }] } as AutomationRepairJobView);
    expect(total.usd).toBeCloseTo(0.0055667, 10);
    expect(total).toMatchObject({ hasCursor: true, incomplete: true });
    for (const usage of [
      { ...probeFields, model: 'some-account-model' },
      { ...probeFields, modelUncertain: true },
    ] as AutomationRepairTokenUsage[]) expect(estimateRepairTokens(usage, 'cursor').usd).toBeNull();
  });
  it('preserves known historical cost in mixed attempts and marks Cursor-derived cost incomplete', () => {
    const usage = { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 100, model: 'gpt-5.5' };
    const total = summarizeRepairUsage({ attempts: [
      { attemptNumber: 1, runtimeMetadata: { codexVersion: 'old' }, result: { usage: { triage: usage } } },
      { attemptNumber: 2, runtimeMetadata: { agentProvider: 'cursor' }, result: { usage: { triage: usage } } },
    ] } as AutomationRepairJobView);
    expect(total.usd).toBeCloseTo(0.0044);
    expect(total.incomplete).toBe(true);
    expect(total.rows[1].usd).toBeNull();
    expect(total.inputTokens).toBe(2000);
  });
});
