'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { aiGenerationApi } from '@/lib/api/ai-generation';
import type { JiraTicket, ProposedTestCase } from '@/lib/api/ai-generation';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { generationProfilesApi } from '@/lib/api/generation-profiles';
import type { GenerationProfile } from '@/lib/api/generation-profiles';
import type { Folder } from '@/types';

interface Props {
  open: boolean;
  onClose: () => void;
  projectId: number;
  initialFolderId?: number;
}

type Step = 'source' | 'review' | 'done';
type SourceTab = 'jira' | 'paste';

interface EditableProposal extends ProposedTestCase {
  selected: boolean;
}

// ── Extract ticket ID from URL or raw ID ──────────────────────────────────

function extractTicketId(input: string): string {
  const trimmed = input.trim();
  // Match /browse/PROJ-123 or /PROJ-123 at end of URL
  const match = trimmed.match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/i) || trimmed.match(/([A-Z][A-Z0-9_]+-\d+)$/i);
  return match ? match[1].toUpperCase() : trimmed;
}

// ── Flatten folder tree ────────────────────────────────────────────────────

function flattenFolders(folders: Folder[], depth = 0): { id: number; label: string }[] {
  const result: { id: number; label: string }[] = [];
  for (const f of folders) {
    result.push({ id: f.id, label: '  '.repeat(depth) + f.name });
    if (f.children?.length) result.push(...flattenFolders(f.children, depth + 1));
  }
  return result;
}

// ── Priority badge ─────────────────────────────────────────────────────────

const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-[var(--chart-1)]/20 text-[var(--chart-1)]',
  medium: 'bg-[var(--gold)]/20 text-[var(--gold)]',
  high: 'bg-[var(--primary)]/20 text-[var(--primary)]',
  critical: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

export default function GenerateFromJiraModal({ open, onClose, projectId, initialFolderId }: Props) {
  const router = useRouter();

  // Steps
  const [step, setStep] = useState<Step>('source');
  const [sourceTab, setSourceTab] = useState<SourceTab>('jira');

  // Source
  const [ticketId, setTicketId] = useState('');
  const [ticket, setTicket] = useState<JiraTicket | null>(null);
  const [fetchingTicket, setFetchingTicket] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [acText, setAcText] = useState('');

  // Folder
  const [folders, setFolders] = useState<{ id: number; label: string }[]>([]);
  const [folderId, setFolderId] = useState<number | ''>('');

  // Generation Profile
  const [profiles, setProfiles] = useState<GenerationProfile[]>([]);
  const [profileId, setProfileId] = useState<number | ''>('');

  // Generation
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [proposals, setProposals] = useState<EditableProposal[]>([]);
  const [suggestedBackground, setSuggestedBackground] = useState<string | null>(null);

  // Creating
  const [creating, setCreating] = useState(false);
  const [createdIds, setCreatedIds] = useState<{ id: number; projectId: number; title: string }[]>([]);

  // Expanded content preview
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  // Load folders and profiles on open
  useEffect(() => {
    if (!open) return;
    foldersApi.getTree(projectId).then((r) => {
      const flat = flattenFolders(r.data);
      setFolders(flat);
      if (initialFolderId && flat.some((f) => f.id === initialFolderId)) {
        setFolderId(initialFolderId);
      } else if (flat.length > 0) {
        setFolderId(flat[0].id);
      }
    }).catch(() => {});
    generationProfilesApi.list(projectId).then((r) => {
      setProfiles(r.data);
    }).catch(() => {});
  }, [open, projectId]);

  // Reset when closed
  useEffect(() => {
    if (!open) {
      setStep('source');
      setSourceTab('jira');
      setTicketId('');
      setTicket(null);
      setFetchError('');
      setAcText('');
      setProfileId('');
      setGenerating(false);
      setGenError('');
      setProposals([]);
      setSuggestedBackground(null);
      setCreatedIds([]);
      setExpanded(new Set());
    }
  }, [open]);

  // ── Jira fetch ──────────────────────────────────────────────────────────

  async function handleFetchTicket() {
    if (!ticketId.trim()) return;
    setFetchingTicket(true);
    setFetchError('');
    setTicket(null);
    try {
      const res = await aiGenerationApi.fetchJiraTicket(projectId, extractTicketId(ticketId));
      setTicket(res.data);
      if (res.data.acceptanceCriteria) setAcText(res.data.acceptanceCriteria);
    } catch (e: any) {
      setFetchError(e?.message ?? 'Failed to fetch ticket');
    } finally {
      setFetchingTicket(false);
    }
  }

  // ── Generate ────────────────────────────────────────────────────────────

  async function handleGenerate() {
    const text = acText.trim() || ticket?.summary?.trim() || '';
    if (!text) return;
    setGenerating(true);
    setGenError('');
    try {
      const res = sourceTab === 'jira' && ticket?.id
        ? await aiGenerationApi.generateFromJiraSubgraph(projectId, {
          ticketId: ticket.id,
          profileId: profileId || undefined,
          folderId: folderId || undefined,
        })
        : await aiGenerationApi.generate(projectId, {
          acText: text,
          ticketRef: ticket?.id,
          profileId: profileId || undefined,
          folderId: folderId || undefined,
        });
      setProposals(res.data.proposals.map((p) => ({ ...p, selected: true })));
      setSuggestedBackground(res.data.suggestedBackground);
      setStep('review');
    } catch (e: any) {
      setGenError(e?.message ?? 'Generation failed');
    } finally {
      setGenerating(false);
    }
  }

  // ── Create ──────────────────────────────────────────────────────────────

  async function handleCreate() {
    const selected = proposals.filter((p) => p.selected);
    if (!selected.length || !folderId) return;
    setCreating(true);
    const created: typeof createdIds = [];
    for (const p of selected) {
      try {
        const metadata: { key: string; value: string }[] = [];
        if (ticket?.id) metadata.push({ key: 'jiraTicketRef', value: ticket.id });
        // Proposal titles are editable before creation, so they carry whatever
        // the user typed as readily as any other title field.
        const title = p.title.trim();
        const res = await testCasesApi.create(folderId as number, {
          title,
          content: p.content,
          priority: p.priority,
          metadata,
        });
        created.push({ id: res.data.id, projectId: res.data.projectId, title });
      } catch {
        // skip failed individual creates
      }
    }
    if (suggestedBackground && folderId) {
      try {
        await foldersApi.update(projectId, folderId as number, { background: suggestedBackground });
      } catch {
        // best-effort
      }
    }
    setCreatedIds(created);
    setCreating(false);
    setStep('done');
    router.refresh();
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  function toggleExpand(i: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  }

  function updateProposal(i: number, patch: Partial<EditableProposal>) {
    setProposals((prev) => prev.map((p, idx) => idx === i ? { ...p, ...patch } : p));
  }

  const selectedCount = proposals.filter((p) => p.selected).length;

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-2xl p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-0">
          <DialogTitle className="flex items-center gap-2 text-base">
            <span className="text-[var(--chart-3)]">✦</span>
            Generate Test Cases from AC
          </DialogTitle>
        </DialogHeader>

        {/* ── Step 1: Source ── */}
        {step === 'source' && (
          <div className="flex flex-col gap-4 px-6 py-4">
            {/* Tabs */}
            <div className="flex gap-1 p-1 bg-[var(--surface-200)] rounded-lg w-fit">
              {(['jira', 'paste'] as SourceTab[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setSourceTab(tab)}
                  className={cn(
                    'px-3 py-1 text-sm rounded-md transition-colors',
                    sourceTab === tab
                      ? 'bg-[var(--card)] shadow-sm text-[var(--foreground)] font-medium'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                  )}
                >
                  {tab === 'jira' ? 'Jira Ticket' : 'Paste AC'}
                </button>
              ))}
            </div>

            {/* Jira tab */}
            {sourceTab === 'jira' && (
              <div className="flex flex-col gap-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="e.g. PROJ-123"
                    value={ticketId}
                    onChange={(e) => setTicketId(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleFetchTicket()}
                    className="flex-1 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleFetchTicket}
                    disabled={fetchingTicket || !ticketId.trim()}
                  >
                    {fetchingTicket ? <Spinner className="w-4 h-4" /> : 'Fetch'}
                  </Button>
                </div>

                {fetchError && (
                  <p className="text-xs text-[var(--destructive)]">{fetchError}</p>
                )}

                {ticket && (
                  <div className="rounded-lg border border-[var(--border)] p-3 bg-[var(--surface-200)]">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <span className="text-xs font-mono text-[var(--muted-foreground)]">{ticket.id}</span>
                      <a href={ticket.url} target="_blank" rel="noopener noreferrer" className="text-xs text-[var(--chart-3)] hover:underline shrink-0">
                        Open in Jira ↗
                      </a>
                    </div>
                    <p className="text-sm font-medium text-[var(--foreground)] mb-2">{ticket.summary}</p>
                    {ticket.acceptanceCriteria ? (
                      <p className="text-xs text-[var(--muted-foreground)] line-clamp-3 whitespace-pre-wrap">
                        {ticket.acceptanceCriteria}
                      </p>
                    ) : (
                      <p className="text-xs text-[var(--gold)] italic">No AC field found — using ticket summary</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Paste tab */}
            {sourceTab === 'paste' && (
              <textarea
                rows={6}
                placeholder="Paste Acceptance Criteria here…"
                value={acText}
                onChange={(e) => setAcText(e.target.value)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] resize-none font-mono"
              />
            )}

            {/* Folder selector */}
            <div className="flex flex-col gap-1">
              <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Target folder</label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(Number(e.target.value))}
                className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
              >
                <option value="">— select folder —</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </select>
            </div>

            {/* Generation Profile selector */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
                  Generation Profile
                  <span className="text-[var(--muted-foreground)] font-normal ml-1 opacity-70">— optional</span>
                </label>
                {profiles.length === 0 && (
                  <Link
                    href={`/projects/${projectId}/generation-profiles`}
                    onClick={onClose}
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    Create one ↗
                  </Link>
                )}
              </div>
              <select
                value={profileId}
                onChange={(e) => setProfileId(e.target.value ? Number(e.target.value) : '')}
                disabled={profiles.length === 0}
                className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] outline-none focus:border-[var(--ring)] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="">— None —</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}{p.description ? ` — ${p.description}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {genError && <p className="text-xs text-[var(--destructive)]">{genError}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
              <Button
                variant="cta"
                size="sm"
                onClick={handleGenerate}
                disabled={generating || (!acText.trim() && !ticket)}
                className="gap-1.5"
              >
                {generating ? <><Spinner className="w-3.5 h-3.5" /> Generating…</> : '✦ Generate'}
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 2: Review ── */}
        {step === 'review' && (
          <div className="flex flex-col">
            <div className="px-6 py-3 border-b border-[var(--border)] flex items-center justify-between">
              <span className="text-sm text-[var(--muted-foreground)]">
                {proposals.length} scenario{proposals.length !== 1 ? 's' : ''} generated
                {ticket && <span className="ml-1 text-[var(--muted-foreground)] opacity-70">· {ticket.id}</span>}
              </span>
              <button
                onClick={() => {
                  const allSelected = proposals.every((p) => p.selected);
                  setProposals((prev) => prev.map((p) => ({ ...p, selected: !allSelected })));
                }}
                className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                {proposals.every((p) => p.selected) ? 'Deselect all' : 'Select all'}
              </button>
            </div>

            <div className="max-h-[55vh] overflow-y-auto divide-y divide-[var(--border)]">
              {proposals.map((p, i) => (
                <div key={i} className={cn('px-6 py-4', !p.selected && 'opacity-50')}>
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={p.selected}
                      onChange={(e) => updateProposal(i, { selected: e.target.checked })}
                      className="mt-1 shrink-0 accent-[var(--accent)]"
                    />
                    <div className="flex-1 min-w-0">
                      {/* Title */}
                      <input
                        type="text"
                        value={p.title}
                        onChange={(e) => updateProposal(i, { title: e.target.value })}
                        className="w-full text-sm font-medium text-[var(--foreground)] bg-transparent border-b border-transparent hover:border-[var(--border)] focus:border-[var(--accent)] outline-none pb-0.5 mb-2"
                      />

                      {/* Priority + expand toggle */}
                      <div className="flex items-center gap-2 mb-2">
                        <div className="flex gap-1">
                          {PRIORITIES.map((pri) => (
                            <button
                              key={pri}
                              onClick={() => updateProposal(i, { priority: pri })}
                              className={cn(
                                'text-xs px-1.5 py-0.5 rounded-full border transition-colors',
                                p.priority === pri
                                  ? PRIORITY_STYLES[pri]
                                  : 'border-[var(--border)] text-[var(--muted-foreground)] hover:border-[var(--muted-foreground)]',
                              )}
                            >
                              {pri}
                            </button>
                          ))}
                        </div>
                        <button
                          onClick={() => toggleExpand(i)}
                          className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] ml-auto"
                        >
                          {expanded.has(i) ? 'Hide steps ▲' : 'Show steps ▼'}
                        </button>
                      </div>

                      {/* Similarity warning */}
                      {p.similarExisting.length > 0 && p.similarExisting[0].similarity > 0.85 && (
                        <div className="mb-2 flex items-center gap-1.5 text-xs text-[var(--gold)] bg-[var(--gold)]/10 border border-[var(--gold)]/20 rounded-md px-2.5 py-1.5">
                          <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 4a8 8 0 100 16 8 8 0 000-16z" />
                          </svg>
                          Similar to {p.similarExisting[0].refId}: {p.similarExisting[0].title} ({Math.round(p.similarExisting[0].similarity * 100)}% match)
                        </div>
                      )}

                      {/* Gherkin content */}
                      {expanded.has(i) && (
                        <textarea
                          rows={Math.min(p.content.split('\n').length + 1, 12)}
                          value={p.content}
                          onChange={(e) => updateProposal(i, { content: e.target.value })}
                          className="w-full font-mono text-xs rounded-md border border-[var(--border)] bg-[var(--surface-100)] px-3 py-2 text-[var(--foreground)] outline-none focus:border-[var(--ring)] resize-y"
                        />
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-6 py-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
              <Button variant="secondary" size="sm" onClick={() => setStep('source')}>← Back</Button>
              <div className="flex items-center gap-2">
                {!folderId && (
                  <span className="text-xs text-[var(--gold)]">Select a target folder first</span>
                )}
                <Button
                  size="sm"
                  onClick={handleCreate}
                  disabled={creating || selectedCount === 0 || !folderId}
                >
                  {creating ? <><Spinner className="w-3.5 h-3.5 mr-1" /> Creating…</> : `Create ${selectedCount} test case${selectedCount !== 1 ? 's' : ''}`}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ── Step 3: Done ── */}
        {step === 'done' && (
          <div className="flex flex-col gap-4 px-6 py-6">
            <div className="flex items-center gap-2 text-[var(--accent)]">
              <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-sm font-medium">
                Created {createdIds.length} test case{createdIds.length !== 1 ? 's' : ''}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              {createdIds.map((tc) => (
                <Link
                  key={tc.id}
                  href={`/projects/${tc.projectId}/test-cases/${tc.id}`}
                  onClick={onClose}
                  className="text-sm text-[var(--chart-3)] hover:underline truncate"
                >
                  {tc.title}
                </Link>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => { setStep('source'); setProposals([]); setCreatedIds([]); setTicket(null); setAcText(''); }}
              >
                Generate more
              </Button>
              <Button size="sm" onClick={onClose}>Done</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
