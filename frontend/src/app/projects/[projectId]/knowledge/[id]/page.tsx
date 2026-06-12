'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { productKnowledgeApi } from '@/lib/api/product-knowledge';
import type { KnowledgeDocument } from '@/lib/api/product-knowledge';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';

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
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function KnowledgeDetailPage({
  params,
}: {
  params: Promise<{ projectId: string; id: string }>;
}) {
  const { projectId: projectIdStr, id: idStr } = use(params);
  const projectId = Number(projectIdStr);
  const id = Number(idStr);
  const router = useRouter();

  const [doc, setDoc] = useState<KnowledgeDocument | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [loadingContent, setLoadingContent] = useState(true);
  const [reindexing, setReindexing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadDoc() {
    try {
      const res = await productKnowledgeApi.get(id);
      setDoc(res.data);
      setEditName(res.data.name);
      setEditDescription(res.data.description ?? '');
    } finally {
      setLoadingDoc(false);
    }
  }

  async function loadContent() {
    try {
      const res = await productKnowledgeApi.getContent(id);
      setContent(res.data.content);
    } finally {
      setLoadingContent(false);
    }
  }

  useEffect(() => {
    loadDoc();
    loadContent();
  }, [id]);

  async function handleReindex() {
    setReindexing(true);
    try {
      await productKnowledgeApi.reindex(id);
      await loadDoc();
      setContent(null);
      setLoadingContent(true);
      await loadContent();
    } finally {
      setReindexing(false);
    }
  }

  async function handleDeleteConfirm() {
    setDeleting(true);
    try {
      await productKnowledgeApi.delete(id);
      router.push(`/projects/${projectId}/knowledge`);
    } catch {
      setDeleting(false);
      setConfirmDeleteOpen(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editName.trim()) return;
    setSaving(true);
    setError('');
    try {
      await productKnowledgeApi.update(id, {
        name: editName.trim(),
        description: editDescription.trim(),
      });
      setEditing(false);
      await loadDoc();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  if (loadingDoc) {
    return (
      <div className="mx-auto max-w-6xl bg-[var(--canvas)] px-6 py-[var(--space-section)]">
        <p className="text-[var(--body-sm)] text-[var(--muted)]">Loading...</p>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="mx-auto max-w-6xl bg-[var(--canvas)] px-6 py-[var(--space-section)]">
        <p className="text-[var(--body-sm)] text-[var(--semantic-error)]">Document not found.</p>
        <Link href={`/projects/${projectId}/knowledge`} className="mt-2 inline-block text-[var(--body-sm)] text-[var(--primary)] hover:underline">
          Back to Knowledge
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div>
        <Link
          href={`/projects/${projectId}/knowledge`}
          className="text-[var(--caption)] text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
        >
          Back to Product Knowledge
        </Link>
      </div>

      <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
        {editing ? (
          <form onSubmit={handleSave} className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Name</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Description</label>
              <input
                type="text"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="Optional"
                className="h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
              />
            </div>
            {error && <p className="text-[var(--caption)] text-[var(--semantic-error)]">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
              <Button type="submit" variant="cta" size="sm" disabled={saving || !editName.trim()}>
                {saving ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex items-start justify-between gap-4 px-6 py-5">
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <h1 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">{doc.name}</h1>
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
              {doc.sourceType === 'file' && doc.sourceUrl && (
                <p className="mt-0.5 text-[var(--body-sm)] text-[var(--muted)]">{doc.sourceUrl}</p>
              )}
              <div className="mt-2 flex items-center gap-3 text-[var(--caption)] text-[var(--muted)]">
                <span>{doc.chunkCount} chunk{doc.chunkCount !== 1 ? 's' : ''}</span>
                <span>-</span>
                <span>{doc.contentLength.toLocaleString()} chars</span>
                <span>-</span>
                <span>Indexed: {formatDate(doc.indexedAt)}</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Edit</Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleReindex}
                disabled={reindexing}
              >
                {reindexing ? 'Indexing...' : 'Reindex'}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={deleting}
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
        <div className="flex items-center justify-between border-b border-[var(--hairline)] px-6 py-3">
          <h2 className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--muted)]">Content</h2>
        </div>
        <div className="px-6 py-5">
          {loadingContent ? (
            <p className="text-[var(--body-sm)] text-[var(--muted)]">Loading content...</p>
          ) : content ? (
            <div className="prose prose-sm max-w-none rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-3 prose-headings:text-[var(--ink)] prose-p:text-[var(--body)] prose-a:text-[var(--primary)] prose-code:rounded prose-code:bg-[var(--surface-card)] prose-code:px-1 prose-code:text-xs prose-code:before:content-none prose-code:after:content-none prose-pre:bg-[var(--surface-card)] prose-blockquote:border-[var(--hairline-strong)] prose-table:text-xs prose-th:bg-[var(--surface-card)] prose-strong:text-[var(--ink)]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
            </div>
          ) : (
            <p className="italic text-[var(--body-sm)] text-[var(--muted)]">No content indexed yet. Click Reindex to process this document.</p>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete document"
        description="Delete this document? This cannot be undone."
        confirmLabel="Delete"
        confirmVariant="destructive"
        loading={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
