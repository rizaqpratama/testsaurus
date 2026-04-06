'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { productKnowledgeApi } from '@/lib/api/product-knowledge';
import type { KnowledgeDocument } from '@/lib/api/product-knowledge';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/cn';

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Text',
  file: 'File',
  confluence: 'Confluence',
};

const SOURCE_COLORS: Record<string, string> = {
  manual: 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  file: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  confluence: 'bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400',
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

  async function handleDelete() {
    if (!confirm('Delete this document? This cannot be undone.')) return;
    setDeleting(true);
    try {
      await productKnowledgeApi.delete(id);
      router.push(`/projects/${projectId}/knowledge`);
    } catch {
      setDeleting(false);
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
      <div className="mx-auto max-w-5xl px-6 py-8">
        <p className="text-sm text-gray-400 dark:text-gray-500">Loading…</p>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-8">
        <p className="text-sm text-red-500">Document not found.</p>
        <Link href={`/projects/${projectId}/knowledge`} className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline mt-2 inline-block">
          ← Back to Knowledge
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-8">
      {/* Breadcrumb */}
      <div>
        <Link
          href={`/projects/${projectId}/knowledge`}
          className="text-xs text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
        >
          ← Product Knowledge
        </Link>
      </div>

      {/* Header */}
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 overflow-hidden">
        {editing ? (
          <form onSubmit={handleSave} className="p-5 flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400">Name</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-purple-400"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400">Description</label>
              <input
                type="text"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="Optional"
                className="rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 outline-none focus:ring-1 focus:ring-purple-400"
              />
            </div>
            {error && <p className="text-xs text-red-500">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={saving || !editName.trim()}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="px-5 py-4 flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{doc.name}</h1>
                <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded-full', SOURCE_COLORS[doc.sourceType])}>
                  {SOURCE_LABELS[doc.sourceType]}
                </span>
              </div>
              {doc.description && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{doc.description}</p>
              )}
              {doc.sourceType === 'confluence' && doc.sourceUrl && (
                <a
                  href={doc.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-teal-600 dark:text-teal-400 hover:underline mt-0.5 block truncate"
                >
                  {doc.sourceUrl}
                </a>
              )}
              {doc.sourceType === 'file' && doc.sourceUrl && (
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{doc.sourceUrl}</p>
              )}
              <div className="flex items-center gap-3 mt-2 text-[11px] text-gray-400 dark:text-gray-500">
                <span>{doc.chunkCount} chunk{doc.chunkCount !== 1 ? 's' : ''}</span>
                <span>·</span>
                <span>{doc.contentLength.toLocaleString()} chars</span>
                <span>·</span>
                <span>Indexed: {formatDate(doc.indexedAt)}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Edit</Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleReindex}
                disabled={reindexing}
              >
                {reindexing ? 'Indexing…' : 'Reindex'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDelete}
                disabled={deleting}
                className="text-red-500 hover:text-red-700 border-red-200 dark:border-red-800/40 hover:border-red-300"
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 dark:border-gray-700/50 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Content</h2>
        </div>
        <div className="px-5 py-4">
          {loadingContent ? (
            <p className="text-sm text-gray-400 dark:text-gray-500">Loading content…</p>
          ) : content ? (
            <div className="prose prose-sm dark:prose-invert max-w-none
              prose-headings:text-gray-900 dark:prose-headings:text-gray-100
              prose-p:text-gray-700 dark:prose-p:text-gray-300
              prose-a:text-indigo-600 dark:prose-a:text-indigo-400
              prose-code:bg-gray-100 dark:prose-code:bg-gray-800 prose-code:px-1 prose-code:rounded prose-code:text-xs prose-code:before:content-none prose-code:after:content-none
              prose-pre:bg-gray-100 dark:prose-pre:bg-gray-800
              prose-blockquote:border-purple-300 dark:prose-blockquote:border-purple-700
              prose-table:text-xs prose-th:bg-gray-50 dark:prose-th:bg-gray-800/50
              prose-strong:text-gray-900 dark:prose-strong:text-gray-100">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
            </div>
          ) : (
            <p className="text-sm text-gray-400 dark:text-gray-500 italic">No content indexed yet. Click Reindex to process this document.</p>
          )}
        </div>
      </div>
    </div>
  );
}
