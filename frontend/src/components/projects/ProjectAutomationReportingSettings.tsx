'use client';

import { useEffect, useState } from 'react';
import type { AutomationReportingTestRun, TestRun } from '@/types';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { projectsApi } from '@/lib/api/projects';
import { testRunsApi } from '@/lib/api/test-runs';

export default function ProjectAutomationReportingSettings({ projectId }: { projectId: number }) {
  const [selected, setSelected] = useState<AutomationReportingTestRun[]>([]);
  const [candidates, setCandidates] = useState<TestRun[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const selectedIds = new Set(selected.map((run) => run.id));

  async function load() {
    setLoading(true);
    try {
      const [selectionResponse, runResponse] = await Promise.all([
        projectsApi.getAutomationReportingRuns(projectId),
        testRunsApi.list(projectId, { executionMode: 'automated', limit: 50, q: query || undefined }),
      ]);
      setSelected(selectionResponse.data);
      setCandidates(runResponse.data);
    } catch {
      setMessage('Unable to load automation reporting settings.');
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [projectId]);

  async function search(event: React.FormEvent) { event.preventDefault(); await load(); }
  function add(run: TestRun) {
    if (selectedIds.has(run.id) || selected.length >= 50) return;
    setSelected((current) => [...current, { id: run.id, name: run.name, branch: run.branch ?? null, status: run.status }]);
    setMessage(null);
  }
  function remove(id: number) { setSelected((current) => current.filter((run) => run.id !== id)); setMessage(null); }
  async function save() {
    setSaving(true); setMessage(null);
    try {
      const response = await projectsApi.saveAutomationReportingRuns(projectId, selected.map((run) => run.id));
      setSelected(response.data); setMessage('Saved. The dashboard will update after the next daily refresh at 00:10 UTC.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to save reporting settings.'); }
    finally { setSaving(false); }
  }

  if (loading) return <div className="flex justify-center py-10"><Spinner /></div>;
  return <div className="space-y-6">
    <div className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--canvas-soft)] p-4 text-sm text-[var(--body)]">
      Select up to 50 automated test runs. Every day at 00:10 UTC, the dashboard aggregates the latest 30 clean completed results per selected run from the last three months. Failed and error results are combined; skipped and unexecuted tests are excluded.
    </div>
    {message && <p className={message.startsWith('Saved') ? 'text-sm text-[var(--body)]' : 'rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]'}>{message}</p>}
    <section>
      <div className="mb-3 flex items-center justify-between"><h3 className="text-[var(--title-sm)] font-medium text-[var(--ink)]">Selected runs ({selected.length}/50)</h3><Button variant="cta" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save selection'}</Button></div>
      {selected.length === 0 ? <p className="rounded-[var(--rounded-md)] border border-dashed border-[var(--hairline)] p-4 text-sm text-[var(--muted)]">No test runs selected.</p> : <div className="space-y-2">{selected.map((run) => <div key={run.id} className="flex items-center justify-between rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2"><div><p className="text-sm font-medium text-[var(--ink)]">{run.name}</p><p className="text-xs text-[var(--muted)]">{run.branch ?? 'No branch'} · {run.status.replace('_', ' ')}</p></div><Button variant="outline" size="sm" onClick={() => remove(run.id)}>Remove</Button></div>)}</div>}
    </section>
    <section>
      <h3 className="mb-3 text-[var(--title-sm)] font-medium text-[var(--ink)]">Automated test runs</h3>
      <form className="mb-3 flex gap-2" onSubmit={search}><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search automated test runs" className="h-9 flex-1 rounded-md border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-sm text-[var(--ink)]" /><Button type="submit" variant="outline">Search</Button></form>
      {candidates.length === 0 ? <p className="text-sm text-[var(--muted)]">No automated test runs found.</p> : <div className="space-y-2">{candidates.map((run) => <div key={run.id} className="flex items-center justify-between rounded-[var(--rounded-md)] border border-[var(--hairline)] px-3 py-2"><div><p className="text-sm font-medium text-[var(--ink)]">{run.name}</p><p className="text-xs text-[var(--muted)]">{run.branch ?? 'No branch'} · {run.status.replace('_', ' ')}</p></div><Button size="sm" variant="outline" disabled={selectedIds.has(run.id) || selected.length >= 50} onClick={() => add(run)}>{selectedIds.has(run.id) ? 'Selected' : 'Select'}</Button></div>)}</div>}
    </section>
  </div>;
}
