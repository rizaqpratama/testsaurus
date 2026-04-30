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
  low: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
  medium: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  high: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  critical: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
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
      const res = await aiGenerationApi.generate(projectId, {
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
        const res = await testCasesApi.create(folderId as number, {
          title: p.title,
          content: p.content,
          priority: p.priority,
          metadata,
        });
        created.push({ id: res.data.id, projectId: res.data.projectId, title: p.title });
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
            <span className="text-purple-500">✦</span>
            Generate Test Cases from AC
          </DialogTitle>
        </DialogHeader>

        {/* ── Step 1: Source ── */}
        {step === 'source' && (
          <div className="flex flex-col gap-4 px-6 py-4">
            {/* Tabs */}
            <div className="flex gap-1 p-1 bg-gray-100 dark:bg-gray-800 rounded-lg w-fit">
              {(['jira', 'paste'] as SourceTab[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setSourceTab(tab)}
                  className={cn(
                    'px-3 py-1 text-sm rounded-md transition-colors',
                    sourceTab === tab
                      ? 'bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-gray-100 font-medium'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-700',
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
                    className="flex-1 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 outline-none focus:ring-1 focus:ring-purple-400"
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
                  <p className="text-xs text-red-500">{fetchError}</p>
                )}

                {ticket && (
                  <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 bg-gray-50 dark:bg-gray-800/50">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <span className="text-xs font-mono text-gray-400">{ticket.id}</span>
                      <a href={ticket.url} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-500 hover:underline shrink-0">
                        Open in Jira ↗
                      </a>
                    </div>
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200 mb-2">{ticket.summary}</p>
                    {ticket.acceptanceCriteria ? (
                      <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-3 whitespace-pre-wrap">
                        {ticket.acceptanceCriteria}
                      </p>
                    ) : (
                      <p className="text-xs text-amber-500 italic">No AC field found — using ticket summary</p>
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
                className="w-full rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 outline-none focus:ring-1 focus:ring-purple-400 resize-none font-mono"
              />
            )}

            {/* Folder selector */}
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400">Target folder</label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(Number(e.target.value))}
                className="rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-purple-400"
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
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Generation Profile
                  <span className="text-gray-400 font-normal ml-1">— optional</span>
                </label>
                {profiles.length === 0 && (
                  <Link
                    href={`/projects/${projectId}/generation-profiles`}
                    onClick={onClose}
                    className="text-xs text-purple-500 hover:text-purple-600 dark:hover:text-purple-400"
                  >
                    Create one ↗
                  </Link>
                )}
              </div>
              <select
                value={profileId}
                onChange={(e) => setProfileId(e.target.value ? Number(e.target.value) : '')}
                disabled={profiles.length === 0}
                className="rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-purple-400 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="">— None —</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}{p.description ? ` — ${p.description}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {genError && <p className="text-xs text-red-500">{genError}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
              <Button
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
            <div className="px-6 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <span className="text-sm text-gray-600 dark:text-gray-400">
                {proposals.length} scenario{proposals.length !== 1 ? 's' : ''} generated
                {ticket && <span className="ml-1 text-gray-400">· {ticket.id}</span>}
              </span>
              <button
                onClick={() => {
                  const allSelected = proposals.every((p) => p.selected);
                  setProposals((prev) => prev.map((p) => ({ ...p, selected: !allSelected })));
                }}
                className="text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
              >
                {proposals.every((p) => p.selected) ? 'Deselect all' : 'Select all'}
              </button>
            </div>

            <div className="max-h-[55vh] overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
              {proposals.map((p, i) => (
                <div key={i} className={cn('px-6 py-4', !p.selected && 'opacity-50')}>
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={p.selected}
                      onChange={(e) => updateProposal(i, { selected: e.target.checked })}
                      className="mt-1 shrink-0 accent-purple-500"
                    />
                    <div className="flex-1 min-w-0">
                      {/* Title */}
                      <input
                        type="text"
                        value={p.title}
                        onChange={(e) => updateProposal(i, { title: e.target.value })}
                        className="w-full text-sm font-medium text-gray-900 dark:text-gray-100 bg-transparent border-b border-transparent hover:border-gray-200 dark:hover:border-gray-700 focus:border-purple-400 outline-none pb-0.5 mb-2"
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
                                  : 'border-gray-200 dark:border-gray-700 text-gray-400 hover:border-gray-300',
                              )}
                            >
                              {pri}
                            </button>
                          ))}
                        </div>
                        <button
                          onClick={() => toggleExpand(i)}
                          className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 ml-auto"
                        >
                          {expanded.has(i) ? 'Hide steps ▲' : 'Show steps ▼'}
                        </button>
                      </div>

                      {/* Similarity warning */}
                      {p.similarExisting.length > 0 && p.similarExisting[0].similarity > 0.85 && (
                        <div className="mb-2 flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 rounded-md px-2.5 py-1.5">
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
                          className="w-full font-mono text-xs rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-gray-800 dark:text-gray-200 outline-none focus:ring-1 focus:ring-purple-400 resize-y"
                        />
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-6 py-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2">
              <Button variant="secondary" size="sm" onClick={() => setStep('source')}>← Back</Button>
              <div className="flex items-center gap-2">
                {!folderId && (
                  <span className="text-xs text-amber-500">Select a target folder first</span>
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
            <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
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
                  className="text-sm text-blue-600 hover:underline truncate"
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
