'use client';

import { useState } from 'react';
import type { RepairTraceAttempt } from '@testsaurus/shared';
import { automationRepairsApi } from '@/lib/api/automation-repairs';
import Button from '@/components/ui/Button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { RepairDisclosure } from './RepairDisclosure';

export function RepairExecutionTrace({ runId, jobId }: { runId: number; jobId: number }) {
  const [attempts, setAttempts] = useState<RepairTraceAttempt[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  async function load() {
    setLoading(true); setFailed(false);
    try { const response = await automationRepairsApi.trace(runId,jobId); setAttempts(response.data); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  }
  return <RepairDisclosure title="Execution trace">
    <div className="flex flex-col gap-3">
      <p className="text-xs text-[var(--muted-foreground)]">Redacted diagnostics captured when debug mode is enabled. The prompt preview may be shortened. Final explanations describe the agent’s decision; they do not establish that a fix was validated.</p>
      <div><Button type="button" variant="outline" disabled={loading} onClick={() => void load()}>{loading ? 'Loading trace…' : attempts ? 'Refresh trace' : 'Load trace'}</Button></div>
      {loading && <p role="status" className="text-sm text-[var(--muted-foreground)]">Loading execution trace…</p>}
      {failed && <Alert variant="destructive"><AlertTitle>Could not load execution trace</AlertTitle><AlertDescription>Check your connection and test-run permissions, then try again.</AlertDescription></Alert>}
      {attempts && !attempts.some((a) => a.trace?.calls.length) && <p className="text-sm text-[var(--muted-foreground)]">No trace was recorded. Capture applies to future calls with REPAIR_DEBUG=true; existing investigations cannot be reconstructed.</p>}
      {attempts?.map((attempt) => attempt.trace && <RepairDisclosure key={attempt.attemptNumber} title={`Attempt ${attempt.attemptNumber}`}>
        <div className="flex flex-col gap-3">
          {attempt.trace.omittedCalls > 0 && <p className="text-xs text-[var(--muted-foreground)]">{attempt.trace.omittedCalls} additional calls omitted by the capture limit.</p>}
          {attempt.trace.calls.map((call) => <RepairDisclosure key={call.index} title={`${call.phase === 'triage' ? 'Classify failures' : 'Prepare fix'}${call.group ? ` · Group ${call.group}` : ''} · ${call.outcome}`}>
            <div className="flex flex-col gap-3">
              <p className="text-xs text-[var(--muted-foreground)]">Requested model: {call.requestedModel} · Confirmed model: {call.confirmedModel ?? 'Unavailable'}{call.exitCode === undefined ? '' : ` · Exit: ${call.exitCode}`}</p>
              <p className="text-xs text-[var(--muted-foreground)]">Started: {new Date(call.startedAt).toLocaleString()}{call.finishedAt ? ` · Finished: ${new Date(call.finishedAt).toLocaleString()}` : ' · Last saved while running; refresh after completion.'}</p>
              <RepairDisclosure title="Prompt preview">
                {call.promptTruncated && <p className="text-xs text-[var(--muted-foreground)]">Preview truncated at the capture limit.</p>}
                <pre tabIndex={0} aria-label="Redacted worker prompt" className="max-h-80 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">{call.promptPreview || 'Prompt unavailable.'}</pre>
              </RepairDisclosure>
              <RepairDisclosure title="Selected evidence" count={call.evidence.length}>
                {call.evidence.length ? <ul className="flex list-inside list-disc flex-col gap-2 text-xs">{call.evidence.map((e) => <li key={e.id}>#{e.id} · Case item {e.itemId} · {e.name} · {e.mimeType}</li>)}</ul> : <p className="text-xs text-[var(--muted-foreground)]">No attachments were supplied directly to this call. The prompt may reference case evidence or files from the classification pass.</p>}
              </RepairDisclosure>
              <RepairDisclosure title="Tool activity" count={call.tools.length}>
                <div className="flex flex-col gap-2">
                  <p className="text-xs text-[var(--muted-foreground)]">Saved at call completion. Tool arguments and results are omitted.</p>
                  <ol className="flex list-inside list-decimal flex-col gap-1 font-mono text-xs">{call.tools.map((tool,i) => <li key={i}>+{(tool.elapsedMs/1000).toFixed(1)}s · {tool.tool} · {tool.status}</li>)}</ol>
                  {call.toolsOmitted > 0 && <p className="text-xs text-[var(--muted-foreground)]">{call.toolsOmitted} additional tool events omitted.</p>}
                </div>
              </RepairDisclosure>
              <RepairDisclosure title="Final explanation">
                {call.explanationTruncated && <p className="text-xs text-[var(--muted-foreground)]">Explanation truncated at the capture limit.</p>}
                <pre tabIndex={0} aria-label="Cursor final explanation" className="max-h-80 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">{call.explanation || 'No validated structured explanation was captured.'}</pre>
              </RepairDisclosure>
            </div>
          </RepairDisclosure>)}
        </div>
      </RepairDisclosure>)}
    </div>
  </RepairDisclosure>;
}
