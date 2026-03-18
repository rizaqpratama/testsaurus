'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAppStore } from '@/store';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCase, TestCaseStatus, TestCasePriority } from '@/types';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import Spinner from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';

// ─── Status / priority class maps ────────────────────────────────────────────

const TC_STATUS_CLASS: Record<TestCaseStatus, string> = {
  draft: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400',
  active: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  deprecated: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400',
};

const TC_PRIORITY_CLASS: Record<TestCasePriority, string> = {
  low: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
  medium: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  high: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  critical: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
};

// ─── Result row ───────────────────────────────────────────────────────────────

function ResultRow({
  tc,
  highlighted,
  onClick,
}: {
  tc: TestCase;
  highlighted: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        'w-full flex items-start gap-3 px-4 py-3 text-left transition-colors',
        highlighted
          ? 'bg-brand-50 dark:bg-brand-900/20'
          : 'hover:bg-gray-50 dark:hover:bg-gray-800/60',
      )}
      onClick={onClick}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          {tc.refId && (
            <span className="font-mono text-xs text-gray-400 dark:text-gray-500 shrink-0">
              {tc.refId}
            </span>
          )}
          {tc.refId && <span className="text-gray-300 dark:text-gray-600 text-xs">·</span>}
          <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
            {tc.title}
          </span>
        </div>
        {tc.folder && (
          <span className="text-xs text-gray-400 dark:text-gray-500">
            {tc.folder.name}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0 mt-0.5">
        <span className={cn('inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-medium', TC_STATUS_CLASS[tc.status])}>
          {tc.status}
        </span>
        <span className={cn('inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-medium', TC_PRIORITY_CLASS[tc.priority])}>
          {tc.priority}
        </span>
      </div>
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function SearchDialog() {
  const { activeModal, closeModal, activeProjectId } = useAppStore();
  const open = activeModal === 'search';
  const router = useRouter();

  const [q, setQ] = useState('');
  const [scopeToProject, setScopeToProject] = useState(true);
  const [results, setResults] = useState<TestCase[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [highlighted, setHighlighted] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset state when dialog opens/closes
  useEffect(() => {
    if (open) {
      setQ('');
      setResults([]);
      setTotal(0);
      setHighlighted(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Debounced search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!q.trim()) {
      setResults([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const projectId = scopeToProject && activeProjectId ? activeProjectId : undefined;
        const res = await testCasesApi.search({ q: q.trim(), projectId, limit: 10 });
        setResults(res.data);
        setTotal(res.meta.total);
        setHighlighted(0);
      } catch {
        setResults([]);
        setTotal(0);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [q, scopeToProject, activeProjectId]);

  function navigate(tc: TestCase) {
    router.push(`/projects/${tc.projectId}/test-cases/${tc.id}`);
    closeModal();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && results[highlighted]) {
      navigate(results[highlighted]);
    }
  }

  const viewAllHref = activeProjectId && scopeToProject
    ? `/projects/${activeProjectId}/test-cases?q=${encodeURIComponent(q)}`
    : `/test-cases?q=${encodeURIComponent(q)}`;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) closeModal(); }}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-xl p-0 gap-0 overflow-hidden top-[15%] -translate-y-0"
      >
        {/* Search input row */}
        <div className="flex items-center gap-2 border-b border-gray-200 dark:border-gray-700 px-4 py-3">
          <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            placeholder="Search test cases…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={handleKeyDown}
            className="flex-1 bg-transparent text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 outline-none"
          />
          {loading && <Spinner className="w-4 h-4 shrink-0" />}
          {activeProjectId && (
            <button
              onClick={() => { setScopeToProject((v) => !v); setHighlighted(0); }}
              className={cn(
                'shrink-0 text-xs px-2 py-0.5 rounded-full border transition-colors',
                scopeToProject
                  ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-700 dark:bg-brand-900/20 dark:text-brand-400'
                  : 'border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-gray-300',
              )}
            >
              {scopeToProject ? 'This project' : 'All projects'}
            </button>
          )}
        </div>

        {/* Results area */}
        <div className="max-h-[55vh] overflow-y-auto">
          {!q.trim() ? (
            <p className="text-xs text-gray-400 dark:text-gray-500 px-4 py-6 text-center">
              Start typing to search…
            </p>
          ) : results.length === 0 && !loading ? (
            <p className="text-xs text-gray-400 dark:text-gray-500 px-4 py-6 text-center">
              No results for &ldquo;{q}&rdquo;
            </p>
          ) : (
            <div>
              {results.map((tc, i) => (
                <ResultRow
                  key={tc.id}
                  tc={tc}
                  highlighted={i === highlighted}
                  onClick={() => navigate(tc)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-100 dark:border-gray-800 px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-3 text-xs text-gray-400 dark:text-gray-500">
            <span className="flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded border border-gray-200 dark:border-gray-700 font-mono text-[10px]">↑↓</kbd>
              navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded border border-gray-200 dark:border-gray-700 font-mono text-[10px]">↩</kbd>
              open
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded border border-gray-200 dark:border-gray-700 font-mono text-[10px]">esc</kbd>
              close
            </span>
          </div>
          {results.length > 0 && total > 10 && (
            <Link
              href={viewAllHref}
              onClick={closeModal}
              className="text-xs text-blue-600 hover:underline"
            >
              {total} results · View all →
            </Link>
          )}
          {results.length > 0 && total <= 10 && (
            <span className="text-xs text-gray-400 dark:text-gray-500">{total} result{total !== 1 ? 's' : ''}</span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
