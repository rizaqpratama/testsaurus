'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { testCasesApi, type TestCaseGherkinIssue } from '@/lib/api/test-cases';

interface GherkinIssuesPanelProps {
  projectId: number;
}

export default function GherkinIssuesPanel({ projectId }: GherkinIssuesPanelProps) {
  const [issues, setIssues] = useState<TestCaseGherkinIssue[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    testCasesApi
      .listGherkinIssues(projectId)
      .then((res) => {
        if (!cancelled) setIssues(res.data);
      })
      .catch(() => {
        if (!cancelled) setIssues([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (loading) return null;
  if (!issues?.length) return null;

  const visible = expanded ? issues : issues.slice(0, 5);

  return (
    <div className="rounded-lg border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[var(--destructive)]">
            {issues.length} test case{issues.length !== 1 ? 's' : ''} with invalid Gherkin
          </p>
          <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
            Fix content before adding cases to runs. Metadata-only edits remain allowed.
          </p>
        </div>
        {issues.length > 5 && (
          <button
            type="button"
            className="text-xs font-medium text-[var(--accent)] hover:opacity-80"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Show fewer' : `Show all ${issues.length}`}
          </button>
        )}
      </div>
      <ul className="mt-3 flex flex-col gap-2">
        {visible.map((issue) => (
          <li key={issue.testCaseId} className="text-sm">
            <Link
              href={`/projects/${projectId}/test-cases/${issue.testCaseId}`}
              className="font-medium text-[var(--foreground)] hover:text-[var(--accent)]"
            >
              {issue.refId ?? `TC-${issue.testCaseId}`}
            </Link>
            <span className="text-[var(--muted-foreground)]"> — {issue.title}</span>
            <p className="text-xs text-[var(--destructive)] mt-0.5">{issue.reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
