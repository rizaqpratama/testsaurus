'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { testSuitesApi } from '@/lib/api/test-suites';

type PendingConnectState = {
  state: string;
  projectId: number;
  suiteId: number;
  githubRepoOwner?: string;
  githubRepoName?: string;
  githubRepoUrl?: string;
  defaultBranch?: string;
  workflowFile?: string;
};

export default function GithubConnectCallbackPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [message, setMessage] = useState('Finalizing GitHub connection...');
  const [error, setError] = useState('');

  useEffect(() => {
    const run = async () => {
      try {
        const installationId = searchParams.get('installation_id');
        const state = searchParams.get('state');
        if (!installationId || !state) {
          setError('Missing installation_id/state in GitHub callback URL.');
          return;
        }

        const raw = localStorage.getItem('testsaurus:github-connect-state');
        if (!raw) {
          setError('No pending GitHub connect session found. Start connect from suite settings.');
          return;
        }
        const pending = JSON.parse(raw) as PendingConnectState;
        if (pending.state !== state) {
          setError('GitHub callback state mismatch. Please restart connect flow.');
          return;
        }

        const res = await testSuitesApi.completeGithubConnect(pending.projectId, pending.suiteId, {
          state,
          installationId,
          githubRepoOwner: pending.githubRepoOwner,
          githubRepoName: pending.githubRepoName,
          githubRepoUrl: pending.githubRepoUrl,
          defaultBranch: pending.defaultBranch,
          workflowFile: pending.workflowFile,
        });

        localStorage.removeItem('testsaurus:github-connect-state');
        setMessage(`GitHub connected to suite \"${res.data.name}\". Redirecting...`);
        router.replace(`/projects/${pending.projectId}/test-cases`);
      } catch (err: any) {
        setError(err.message || 'Failed to finalize GitHub connection.');
      }
    };

    void run();
  }, [router, searchParams]);

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-4">
      <h1 className="text-xl font-semibold text-[var(--foreground)]">GitHub Connection</h1>
      {!error ? (
        <p className="text-sm text-[var(--muted-foreground)]">{message}</p>
      ) : (
        <>
          <p className="text-sm bg-[var(--destructive)]/10 text-[var(--destructive)] rounded px-3 py-2">{error}</p>
          <Link className="text-sm text-[var(--accent)] hover:underline" href="/projects">
            Back to projects
          </Link>
        </>
      )}
    </div>
  );
}
