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
  manual: 'bg-[var(--surface-strong)] text-[var(--ink)]',
  file: 'bg-[var(--surface-strong)] text-[var(--ink)]',
  confluence: 'bg-[var(--surface-strong)] text-[var(--ink)]',
};

function formatDate(iso: string | null): string {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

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
      <div className="flex w-fit gap-1 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-1">
        {([['text', 'Paste text'], ['file', 'Upload file'], ['confluence', 'Confluence URL']] as [Tab, string][]).map(
          ([t, label]) => (
            <button
              key={t}
              type="button"
              className={cn(
                'rounded-[var(--rounded-sm)] px-3 py-1.5 text-[var(--caption)] font-medium transition-colors',
                tab === t
                  ? 'border border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--ink)]'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]',
              )}
              onClick={() => setTab(t)}
            >
              {label}
            </button>
          ),
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
          Name <span className="text-[var(--semantic-error)]">*</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Booking Flow Spec, Payment Rules"
          className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
          Description <span className="font-normal text-[var(--muted)]">(optional)</span>
        </label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short note about this document"
          className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
        />
      </div>

      {tab === 'text' && (
        <div className="flex flex-col gap-1">
          <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
            Content <span className="text-[var(--semantic-error)]">*</span>
          </label>
          <textarea
            rows={10}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste your product documentation, business rules, or domain knowledge here..."
            className="resize-y rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
          />
        </div>
      )}

      {tab === 'file' && (
        <div className="flex flex-col gap-1">
          <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
            File <span className="text-[var(--semantic-error)]">*</span>
            <span className="ml-1 font-normal text-[var(--muted)]">- .txt, .md, or .pdf</span>
          </label>
          <div
            className="cursor-pointer rounded-[var(--rounded-md)] border border-dashed border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-6 text-center transition-colors hover:border-[var(--hairline-strong)]"
            onClick={() => fileRef.current?.click()}
          >
            {file ? (
              <p className="text-[var(--body-md)] font-medium text-[var(--ink)]">{file.name}</p>
            ) : (
              <>
                <p className="text-[var(--body-sm)] text-[var(--muted)]">Click to select a file</p>
                <p className="mt-1 text-[var(--caption)] text-[var(--muted)]">Supported: .txt, .md, .pdf</p>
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
          <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">
            Confluence page URL <span className="text-[var(--semantic-error)]">*</span>
          </label>
          <input
            type="url"
            value={confluenceUrl}
            onChange={(e) => setConfluenceUrl(e.target.value)}
            placeholder="https://your-org.atlassian.net/wiki/spaces/PROJ/pages/123456789"
            className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
          />
        </div>
      )}

      {error && <p className="text-[var(--caption)] text-[var(--semantic-error)]">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="cta" size="sm" disabled={saving || !canSubmit}>
          {saving ? 'Saving...' : 'Add document'}
        </Button>
      </div>
    </form>
  );
}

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
        <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">Name</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="mb-1 block text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.88px] text-[var(--ink)]">Description</label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional"
          className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
        />
      </div>
      {error && <p className="text-[var(--caption)] text-[var(--semantic-error)]">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="cta" size="sm" disabled={saving || !name.trim()}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </div>
    </form>
  );
}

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
    <div className="mx-auto flex max-w-6xl flex-col gap-8 bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">
            Product Knowledge
          </h1>
          <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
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

      {adding && (
        <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
          <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">New Document</h2>
          <div className="mt-4">
            <AddDocumentForm
              projectId={projectId}
              onSaved={() => { setAdding(false); loadDocs(); }}
              onCancel={() => setAdding(false)}
            />
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-[var(--body-sm)] text-[var(--muted)]">Loading...</p>
      ) : docs.length === 0 && !adding ? (
        <div className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline)] bg-[var(--surface-card)] py-16 text-center">
          <p className="text-[var(--body-md)] text-[var(--muted)]">No knowledge documents yet.</p>
          <p className="mt-1 text-[var(--caption)] text-[var(--muted)]">
            Add Confluence pages, PDFs, or paste text to give the AI more context when generating test cases.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className={cn(
                'overflow-hidden rounded-[var(--rounded-lg)] border bg-[var(--surface-card)]',
                editingId === doc.id
                  ? 'border-[var(--hairline-strong)]'
                  : 'border-[var(--hairline)]',
              )}
            >
              {editingId === doc.id ? (
                <div className="p-6">
                  <h2 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Edit Document</h2>
                  <div className="mt-4">
                    <EditDocumentForm
                      doc={doc}
                      onSaved={() => { setEditingId(null); loadDocs(); }}
                      onCancel={() => setEditingId(null)}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-4 px-6 py-5">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <Link
                          href={`/projects/${projectId}/knowledge/${doc.id}`}
                          className="text-[var(--title-md)] font-semibold text-[var(--ink)] transition-colors hover:text-[var(--primary)]"
                        >
                          {doc.name}
                        </Link>
                        <span className={cn('rounded-[var(--rounded-pill)] px-2 py-0.5 text-[var(--caption)] font-medium', SOURCE_COLORS[doc.sourceType])}>
                          {SOURCE_LABELS[doc.sourceType]}
                        </span>
                      </div>
                      {doc.description && (
                        <p className="mt-0.5 text-[var(--body-sm)] text-[var(--muted)]">{doc.description}</p>
                      )}
                      {doc.sourceType === 'confluence' && doc.sourceUrl && (
                        <a
                          href={doc.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 block truncate text-[var(--body-sm)] text-[var(--body)] hover:underline"
                        >
                          {doc.sourceUrl}
                        </a>
                      )}
                      <div className="mt-2 flex items-center gap-3 text-[var(--caption)] text-[var(--muted)]">
                        <span>{doc.chunkCount} chunk{doc.chunkCount !== 1 ? 's' : ''}</span>
                        <span>-</span>
                        <span>Indexed: {formatDate(doc.indexedAt)}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleToggleContent(doc.id)}
                        disabled={loadingContentId === doc.id}
                      >
                        {loadingContentId === doc.id ? 'Loading...' : viewingId === doc.id ? 'Hide' : 'View'}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => setEditingId(doc.id)}>Edit</Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleReindex(doc.id)}
                        disabled={reindexingId === doc.id}
                      >
                        {reindexingId === doc.id ? 'Indexing...' : 'Reindex'}
                      </Button>
                      <button
                        onClick={() => handleDelete(doc.id)}
                        disabled={deletingId === doc.id}
                        className="rounded-[var(--rounded-sm)] p-1 text-[var(--muted)] transition-colors hover:text-[var(--semantic-error)] disabled:opacity-50"
                        title="Delete document"
                      >
                        {deletingId === doc.id ? (
                          <span className="text-[var(--caption)]">...</span>
                        ) : (
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                  {viewingId === doc.id && (
                    <div className="border-t border-[var(--hairline)] px-6 py-5">
                      {contentMap[doc.id] ? (
                        <div className="prose prose-sm max-w-none rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-3 prose-headings:text-[var(--ink)] prose-p:text-[var(--body)] prose-a:text-[var(--primary)] prose-code:rounded prose-code:bg-[var(--surface-card)] prose-code:px-1 prose-code:text-xs prose-code:before:content-none prose-code:after:content-none prose-pre:bg-[var(--surface-card)] prose-blockquote:border-[var(--hairline-strong)] prose-table:text-xs prose-th:bg-[var(--surface-card)] prose-strong:text-[var(--ink)]">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {contentMap[doc.id]}
                          </ReactMarkdown>
                        </div>
                      ) : (
                        <p className="italic text-[var(--caption)] text-[var(--muted)]">No content indexed yet.</p>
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
