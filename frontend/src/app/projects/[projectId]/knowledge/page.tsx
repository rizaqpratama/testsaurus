'use client';

import { useState, useEffect, use, useRef } from 'react';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { productKnowledgeApi } from '@/lib/api/product-knowledge';
import type { KnowledgeDocument } from '@/lib/api/product-knowledge';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/cn';

type Tab = 'text' | 'file' | 'confluence';

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Text',
  file: 'File',
  confluence: 'Confluence',
};

const SOURCE_COLORS: Record<string, string> = {
  manual: 'bg-[var(--chart-4)]/20 text-[var(--chart-4)]',
  file: 'bg-[var(--gold)]/20 text-[var(--gold)]',
  confluence: 'bg-[var(--chart-2)]/20 text-[var(--chart-2)]',
};

function formatDate(iso: string | null): string {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

// ─── Add document form ────────────────────────────────────────────────────────

interface AddFormProps {
  projectId: number;
  onSaved: () => void;
  onCancel: () => void;
}

function AddDocumentForm({ projectId, onSaved, onCancel }: AddFormProps) {
  const [tab, setTab] = useState<Tab>('text');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [confluenceUrl, setConfluenceUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const canSubmit = (() => {
    if (!name.trim()) return false;
    if (tab === 'text') return content.trim().length > 0;
    if (tab === 'file') return file !== null;
    if (tab === 'confluence') return confluenceUrl.trim().length > 0;
    return false;
  })();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError('');
    try {
      if (tab === 'text') {
        await productKnowledgeApi.createText(projectId, {
          name: name.trim(),
          description: description.trim() || undefined,
          content: content.trim(),
        });
      } else if (tab === 'file') {
        await productKnowledgeApi.uploadFile(projectId, name.trim(), description.trim(), file!);
      } else {
        await productKnowledgeApi.createConfluence(projectId, {
          name: name.trim(),
          description: description.trim() || undefined,
          url: confluenceUrl.trim(),
        });
      }
      onSaved();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create document');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {/* Tab switcher */}
      <div className="flex gap-1 rounded-lg bg-[var(--surface-200)] p-1 w-fit">
        {([['text', 'Paste text'], ['file', 'Upload file'], ['confluence', 'Confluence URL']] as [Tab, string][]).map(
          ([t, label]) => (
            <button
              key={t}
              type="button"
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                tab === t
                  ? 'bg-[var(--card)] text-[var(--foreground)] shadow-sm'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
              )}
              onClick={() => setTab(t)}
            >
              {label}
            </button>
          ),
        )}
      </div>

      {/* Common fields */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-[var(--foreground)]">
          Name <span className="text-[var(--destructive)]">*</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Booking Flow Spec, Payment Rules"
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-[var(--foreground)]">
          Description <span className="text-[var(--muted-foreground)] font-normal">(optional)</span>
        </label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short note about this document"
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
        />
      </div>

      {/* Tab-specific input */}
      {tab === 'text' && (
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-[var(--foreground)]">
            Content <span className="text-[var(--destructive)]">*</span>
          </label>
          <textarea
            rows={10}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste your product documentation, business rules, or domain knowledge here…"
            className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20 resize-y"
          />
        </div>
      )}

      {tab === 'file' && (
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-[var(--foreground)]">
            File <span className="text-[var(--destructive)]">*</span>
            <span className="text-[var(--muted-foreground)] font-normal ml-1">— .txt, .md, or .pdf</span>
          </label>
          <div
            className="rounded-md border border-dashed border-[var(--border)] bg-[var(--surface-200)] px-4 py-6 text-center cursor-pointer hover:border-[var(--chart-3)] transition-colors"
            onClick={() => fileRef.current?.click()}
          >
            {file ? (
              <p className="text-sm text-[var(--foreground)] font-medium">{file.name}</p>
            ) : (
              <>
                <p className="text-sm text-[var(--muted-foreground)]">Click to select a file</p>
                <p className="text-xs text-[var(--muted-foreground)] mt-1">Supported: .txt, .md, .pdf</p>
              </>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.pdf"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
      )}

      {tab === 'confluence' && (
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-[var(--foreground)]">
            Confluence page URL <span className="text-[var(--destructive)]">*</span>
          </label>
          <input
            type="url"
            value={confluenceUrl}
            onChange={(e) => setConfluenceUrl(e.target.value)}
            placeholder="https://your-org.atlassian.net/wiki/spaces/PROJ/pages/123456789"
            className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
          />
        </div>
      )}

      {error && <p className="text-xs text-[var(--destructive)]">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="cta" size="sm" disabled={saving || !canSubmit}>
          {saving ? 'Saving…' : 'Add document'}
        </Button>
      </div>
    </form>
  );
}

// ─── Edit form ────────────────────────────────────────────────────────────────

interface EditFormProps {
  doc: KnowledgeDocument;
  onSaved: () => void;
  onCancel: () => void;
}

function EditDocumentForm({ doc, onSaved, onCancel }: EditFormProps) {
  const [name, setName] = useState(doc.name);
  const [description, setDescription] = useState(doc.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError('');
    try {
      await productKnowledgeApi.update(doc.id, {
        name: name.trim(),
        description: description.trim(),
      });
      onSaved();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-[var(--foreground)]">Name</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-[var(--foreground)]">Description</label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional"
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
        />
      </div>
      {error && <p className="text-xs text-[var(--destructive)]">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="cta" size="sm" disabled={saving || !name.trim()}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function KnowledgePage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  const projectId = Number(projectIdStr);

  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [reindexingId, setReindexingId] = useState<number | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [contentMap, setContentMap] = useState<Record<number, string>>({});
  const [loadingContentId, setLoadingContentId] = useState<number | null>(null);

  async function loadDocs() {
    setLoading(true);
    try {
      const res = await productKnowledgeApi.list(projectId);
      setDocs(res.data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadDocs(); }, [projectId]);

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await productKnowledgeApi.delete(id);
      loadDocs();
    } finally {
      setDeletingId(null);
    }
  }

  async function handleToggleContent(id: number) {
    if (viewingId === id) {
      setViewingId(null);
      return;
    }
    setViewingId(id);
    if (contentMap[id] !== undefined) return;
    setLoadingContentId(id);
    try {
      const res = await productKnowledgeApi.getContent(id);
      setContentMap((prev) => ({ ...prev, [id]: res.data.content }));
    } finally {
      setLoadingContentId(null);
    }
  }

  async function handleReindex(id: number) {
    setReindexingId(id);
    try {
      await productKnowledgeApi.reindex(id);
      loadDocs();
    } finally {
      setReindexingId(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-[var(--foreground)]">
            <span className="text-[var(--chart-3)]">⬡</span>
            Product Knowledge
          </h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">
            Store documentation, specs, and business rules. Relevant content is automatically injected when generating test cases from Jira.
          </p>
        </div>
        {!adding && (
          <Button size="sm" variant="cta" onClick={() => setAdding(true)}>
            <Plus className="size-3.5" />
            Add Document
          </Button>
        )}
      </div>

      {/* Add form */}
      {adding && (
        <div className="rounded-lg border border-[var(--chart-3)]/20 bg-[var(--chart-3)]/5 p-5">
          <h2 className="text-sm font-semibold text-[var(--foreground)] mb-4">New Document</h2>
          <AddDocumentForm
            projectId={projectId}
            onSaved={() => { setAdding(false); loadDocs(); }}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}

      {/* List */}
      {loading ? (
        <p className="text-sm text-[var(--muted-foreground)]">Loading…</p>
      ) : docs.length === 0 && !adding ? (
        <div className="text-center py-16 border border-dashed border-[var(--border)] rounded-lg">
          <p className="text-sm text-[var(--muted-foreground)]">No knowledge documents yet.</p>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">
            Add Confluence pages, PDFs, or paste text to give the AI more context when generating test cases.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className={cn(
                'rounded-lg border bg-[var(--card)] overflow-hidden',
                editingId === doc.id
                  ? 'border-[var(--chart-3)]/20'
                  : 'border-[var(--border)]',
              )}
            >
              {editingId === doc.id ? (
                <div className="p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)] mb-4">Edit Document</h2>
                  <EditDocumentForm
                    doc={doc}
                    onSaved={() => { setEditingId(null); loadDocs(); }}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              ) : (
                <>
                  <div className="px-5 py-4 flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                        <Link
                          href={`/projects/${projectId}/knowledge/${doc.id}`}
                          className="text-sm font-semibold text-[var(--foreground)] hover:text-[var(--chart-3)] transition-colors"
                        >
                          {doc.name}
                        </Link>
                        <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded-full', SOURCE_COLORS[doc.sourceType])}>
                          {SOURCE_LABELS[doc.sourceType]}
                        </span>
                      </div>
                      {doc.description && (
                        <p className="text-xs text-[var(--muted-foreground)] mt-0.5">{doc.description}</p>
                      )}
                      {doc.sourceType === 'confluence' && doc.sourceUrl && (
                        <a
                          href={doc.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[var(--chart-2)] hover:underline mt-0.5 block truncate"
                        >
                          {doc.sourceUrl}
                        </a>
                      )}
                      <div className="flex items-center gap-3 mt-1.5 text-[11px] text-[var(--muted-foreground)]">
                        <span>{doc.chunkCount} chunk{doc.chunkCount !== 1 ? 's' : ''}</span>
                        <span>·</span>
                        <span>Indexed: {formatDate(doc.indexedAt)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleToggleContent(doc.id)}
                        disabled={loadingContentId === doc.id}
                      >
                        {loadingContentId === doc.id ? 'Loading…' : viewingId === doc.id ? 'Hide' : 'View'}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => setEditingId(doc.id)}>Edit</Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleReindex(doc.id)}
                        disabled={reindexingId === doc.id}
                      >
                        {reindexingId === doc.id ? 'Indexing…' : 'Reindex'}
                      </Button>
                      <button
                        onClick={() => handleDelete(doc.id)}
                        disabled={deletingId === doc.id}
                        className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--destructive)] transition-colors disabled:opacity-50"
                        title="Delete document"
                      >
                        {deletingId === doc.id ? (
                          <span className="text-xs">...</span>
                        ) : (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                  {viewingId === doc.id && (
                    <div className="border-t border-[var(--border)] px-5 py-4">
                      {contentMap[doc.id] ? (
                        <div className="max-h-96 overflow-y-auto rounded-md bg-[var(--surface-200)] px-4 py-3
                          prose prose-sm dark:prose-invert max-w-none
                          prose-headings:text-[var(--foreground)]
                          prose-p:text-[var(--foreground)]
                          prose-a:text-[var(--chart-3)]
                          prose-code:bg-[var(--surface-400)] prose-code:px-1 prose-code:rounded prose-code:text-xs prose-code:before:content-none prose-code:after:content-none
                          prose-pre:bg-[var(--surface-400)]
                          prose-blockquote:border-[var(--chart-3)]
                          prose-table:text-xs prose-th:bg-[var(--surface-300)]
                          prose-strong:text-[var(--foreground)]">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {contentMap[doc.id]}
                          </ReactMarkdown>
                        </div>
                      ) : (
                        <p className="text-xs text-[var(--muted-foreground)] italic">No content indexed yet.</p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
