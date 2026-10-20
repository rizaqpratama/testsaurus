import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { RepairTraceAttempt } from '@testsaurus/shared';
import { automationRepairsApi } from '@/lib/api/automation-repairs';
import { RepairExecutionTrace } from './RepairExecutionTrace';

vi.mock('@/lib/api/automation-repairs', () => ({automationRepairsApi:{trace:vi.fn()}}));
const attempts: RepairTraceAttempt[]=[{attemptNumber:2,trace:{version:1,omittedCalls:1,calls:[{
  index:1,phase:'triage',group:1,startedAt:'2026-10-20T01:00:00Z',finishedAt:'2026-10-20T01:01:00Z',outcome:'completed',requestedModel:'composer-2.5',confirmedModel:'composer-2.5',exitCode:0,
  promptPreview:'Classify TC-1 using recorded evidence',promptTruncated:true,evidence:[{id:10,itemId:20,name:'failed-step.png',mimeType:'image/png'}],
  tools:[{elapsedMs:1200,tool:'readToolCall',status:'completed'}],toolsOmitted:2,explanation:'The selector references a missing element.',explanationTruncated:false,
}]}}];

describe('operator execution trace',()=>{
 afterEach(()=>{cleanup();vi.clearAllMocks();});
 it('loads only on request and presents bounded diagnostics with explicit truncation',async()=>{
  vi.mocked(automationRepairsApi.trace).mockResolvedValue({data:attempts} as never);
  render(<RepairExecutionTrace runId={134} jobId={20}/>);
  expect(automationRepairsApi.trace).not.toHaveBeenCalled();
  expect(screen.getByText('Execution trace').closest('details')?.open).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Load trace'}));
  await screen.findByText('Attempt 2');
  expect(automationRepairsApi.trace).toHaveBeenCalledWith(134,20);
  expect(screen.getByLabelText('Redacted worker prompt').textContent).toContain('Classify TC-1');
  expect(screen.getByLabelText('Cursor final explanation').textContent).toContain('selector');
  expect(screen.getByText(/#10 · Case item 20/)).toBeTruthy();
  expect(screen.getByText(/readToolCall · completed/)).toBeTruthy();
  expect(screen.getByText('Preview truncated at the capture limit.')).toBeTruthy();
  expect(screen.getByText('2 additional tool events omitted.')).toBeTruthy();
  expect(screen.getByText('1 additional calls omitted by the capture limit.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Refresh trace'}));
  await waitFor(()=>expect(automationRepairsApi.trace).toHaveBeenCalledTimes(2));
 });
 it('explains that old or debug-disabled jobs have no trace',async()=>{
  vi.mocked(automationRepairsApi.trace).mockResolvedValue({data:[{attemptNumber:1,trace:null}]} as never);
  render(<RepairExecutionTrace runId={134} jobId={19}/>);
  fireEvent.click(screen.getByRole('button',{name:'Load trace'}));
  await screen.findByText(/existing investigations cannot be reconstructed/);
 });
 it('handles rejected access without displaying a raw backend response and allows retry',async()=>{
  vi.mocked(automationRepairsApi.trace).mockRejectedValueOnce(new Error('PRIVATE SERVER DETAIL')).mockResolvedValueOnce({data:[]} as never);
  render(<RepairExecutionTrace runId={134} jobId={20}/>);
  fireEvent.click(screen.getByRole('button',{name:'Load trace'}));
  await screen.findByText('Could not load execution trace');
  expect(screen.queryByText('PRIVATE SERVER DETAIL')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Load trace'}));
  await screen.findByText(/No trace was recorded/);
  expect(screen.queryByText('Could not load execution trace')).toBeNull();
 });
 it('disables repeated loads while a request is pending',async()=>{
  let resolve!: (value: never)=>void;
  vi.mocked(automationRepairsApi.trace).mockReturnValue(new Promise(r=>{resolve=r;}));
  render(<RepairExecutionTrace runId={134} jobId={20}/>);
  fireEvent.click(screen.getByRole('button',{name:'Load trace'}));
  expect(screen.getByRole('button',{name:'Loading trace…'}).hasAttribute('disabled')).toBe(true);
  resolve({data:[]} as never);
  await screen.findByText(/No trace was recorded/);
 });
});
