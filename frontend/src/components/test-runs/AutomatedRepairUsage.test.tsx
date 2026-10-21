import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { AutomationRepairJob } from '@/lib/api/automation-repairs';
import { AutomatedRepairUsage } from './AutomatedRepairUsage';

afterEach(cleanup);

describe('repair usage availability', () => {
  it('labels DeepSeek executions and keeps unconfigured pricing unavailable', () => {
    const job={status:'triaged',attempts:[{attemptNumber:1,runtimeMetadata:{harness:'opencode',executions:[
      {id:'deepseek-execution',provider:'deepseek',phase:'triage',status:'completed',requestedModel:'deepseek-flash',
        usage:{inputTokens:100,cachedInputTokens:40,outputTokens:12,model:'deepseek-flash'}},
    ]}}]} as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job}/>);
    expect(screen.getByText('OpenCode · DeepSeek · completed')).toBeTruthy();
    expect(screen.getByText('DeepSeek pricing')).toBeTruthy();
    expect(screen.queryByText('OpenAI pricing')).toBeNull();
    expect(screen.queryByText('Cursor pricing')).toBeNull();
    expect(screen.getByText('Cost unavailable: no verified rate for deepseek-flash in this estimate.')).toBeTruthy();
  });
  it('labels OpenCode provider usage and keeps unverified Gemini pricing unavailable',()=>{
    const usage={inputTokens:500,cachedInputTokens:0,cacheWriteTokens:0,outputTokens:20,model:'gemini-fixture'};
    const job={status:'triaged',attempts:[{attemptNumber:1,runtimeMetadata:{harness:'opencode',primaryProvider:'cursor',executions:[
      {id:'google-call',provider:'google',requestedModel:'gemini-fixture',phase:'triage',batch:0,sequence:2,
        status:'completed',startedAt:'2026-10-20T00:00:00Z',usage}]}}]} as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job}/>);
    expect(screen.getByText(/OpenCode · Google Gemini · completed/)).toBeTruthy();
    expect(screen.getAllByText(/provider-reported/).length).toBeGreaterThan(0);
    expect(screen.getByText('Gemini pricing')).toBeTruthy();
    expect(screen.queryByText('OpenAI pricing')).toBeNull();expect(screen.queryByText('$0.00')).toBeNull();
  });
  it('shows unavailable usage for a completed Cursor attempt rather than zero cost', () => {
    const job = { status: 'triaged', attempts: [{ attemptNumber: 1, runtimeMetadata: { agentProvider: 'cursor' }, result: { usage: { triage: null } } }] } as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job} />);
    expect(screen.getByRole('status').textContent).toContain('unavailable for this Cursor investigation');
    expect(screen.queryByText('$0.00')).toBeNull();
  });
  it('retains measured historical estimates', () => {
    const job = { status: 'triaged', attempts: [{ attemptNumber: 1, runtimeMetadata: { codexVersion: 'old' }, result: { usage: { triage: { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 100, model: 'gpt-5.5' } } } }] } as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job} />);
    expect(screen.getByText('Estimated cost')).toBeTruthy();
    expect(screen.getByText('$0.0044')).toBeTruthy();
  });
  it.each(['queued', 'running', 'triaged'] as const)('shows requested models without inventing confirmed models or costs while %s', (status) => {
    const job = { status, attempts: [
      { attemptNumber: 1, runtimeMetadata: { agentProvider: 'cursor', requestedModel: 'composer-2.5' }, result: { usage: { triage: null } } },
      { attemptNumber: 2, runtimeMetadata: { agentProvider: 'cursor', requestedModel: 'composer-2.5-fast' }, result: null },
    ] } as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job} />);
    expect(screen.getByText('Attempt 1 · Requested model: Composer 2.5 · Confirmed model unavailable')).toBeTruthy();
    expect(screen.getByText('Attempt 2 · Requested model: composer-2.5-fast · Confirmed model unavailable')).toBeTruthy();
    expect(screen.queryByText('$0.00')).toBeNull();
  });
  it('does not show an OpenAI price or link for source-only Cursor usage', () => {
    const job = { status: 'triaged', attemptCount: 1, result: { usage: { triage: {
      inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100,
      accounting: { source: 'cursor_terminal', coverage: 'partial' },
    } } } } as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job} />);
    expect(screen.getByText('Cost unavailable: the reported model is unknown.')).toBeTruthy();
    expect(screen.getByText('Cursor pricing')).toBeTruthy();
    expect(screen.queryByText('OpenAI pricing')).toBeNull();
    expect(screen.queryByText(/GPT-5.5/)).toBeNull();
  });
  it('shows measured Composer 2.5 tokens with an estimate, cache writes, and Cursor pricing', () => {
    const usage = { inputTokens: 18_025, cachedInputTokens: 12_511, outputTokens: 123, cacheWriteTokens: 0, model: 'composer-2.5', accounting: { source: 'cursor_terminal', coverage: 'partial' } };
    const job = { status: 'triaged', attempts: [{ attemptNumber: 1, runtimeMetadata: { agentProvider: 'cursor', requestedModel: 'composer-2.5' }, result: { usage: { triage: usage } } }] } as unknown as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job} />);
    expect(screen.getByText('Partial estimated cost')).toBeTruthy();
    expect(screen.getByText('$0.0056')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Usage and estimated cost' }).textContent)
      .toContain('Input: 18,025 · Cached: 12,511 · Output: 123 tokens · Cache writes: 0');
    expect(screen.getByText(/Composer 2\.5/)).toBeTruthy();
    expect(screen.getByText(/As of 19 Oct 2026/)).toBeTruthy();
    expect(screen.getByText('Cursor pricing')).toBeTruthy();
    expect(screen.queryByText('OpenAI pricing')).toBeNull();
    expect(screen.getAllByText(/CLI-reported/).length).toBeGreaterThan(0);
  });
  it('keeps measured usage from another agent\'s models unpriced rather than inheriting rates', () => {
    const job = { status: 'triaged', attempts: [{ attemptNumber: 1, runtimeMetadata: { agentProvider: 'cursor' }, result: { usage: { triage: { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 100, model: 'account-model' } } } }] } as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job} />);
    expect(screen.getByText(/Cost unavailable: no verified rate for account-model/i)).toBeTruthy();
    expect(screen.queryByText('$0.00')).toBeNull();
  });
  it('marks unpriced cache-write tokens without selling a partial estimate as a cost', () => {
    const usage = { inputTokens: 18_115, cachedInputTokens: 12_511, outputTokens: 123, cacheWriteTokens: 90, model: 'composer-2.5' };
    const job = { status: 'triaged', attempts: [{ attemptNumber: 1, runtimeMetadata: { agentProvider: 'cursor' }, result: { usage: { triage: usage } } }] } as unknown as AutomationRepairJob;
    render(<AutomatedRepairUsage job={job} />);
    expect(screen.getAllByText('Cost unavailable').length).toBeGreaterThan(0);
    expect(screen.getByText(/90 cache-write tokens have no established Composer rate/)).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Usage and estimated cost' }).textContent).toContain('Cache writes: 90');
  });
});
