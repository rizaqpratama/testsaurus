'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { ErrorRateContributors } from '@testsaurus/shared';
import { projectsApi } from '@/lib/api/projects';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { DataTable } from '../views/NumericViews';
export default function ErrorRateContributorDialog({
  projectId,
  snapshotId,
  onClose,
}: {
  projectId: number;
  snapshotId: number | null;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ErrorRateContributors | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setPage(1);
  }, [snapshotId]);
  useEffect(() => {
    if (snapshotId === null) return;
    let active = true;
    const controller = new AbortController();
    setData(null);
    setError('');
    projectsApi
      .getErrorRateContributors(projectId, snapshotId, page, controller.signal)
      .then((r) => {
        if (active) setData(r.data);
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : 'Unable to load saved evidence.',
          );
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [projectId, snapshotId, page, retry]);
  return (
    <Modal
      open={snapshotId !== null}
      title="Error Rate calculation evidence"
      size="lg"
      onClose={onClose}
    >
      {error ? (
        <div className="flex flex-col gap-3">
          <p role="alert" className="text-[var(--destructive)]">
            {error}
          </p>
          <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
            Retry evidence
          </Button>
        </div>
      ) : !data ? (
        <p role="status">Loading saved contributors…</p>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm">
            Calculation #{data.snapshot.snapshotId} ·{' '}
            {new Date(data.snapshot.calculatedAt).toISOString()} ·{' '}
            {data.snapshot.failureRate === null
              ? 'Unavailable'
              : `${data.snapshot.failureRate}%`}
          </p>
          <p className="text-sm">
            Saved counts: {data.snapshot.failedCount} failed +{' '}
            {data.snapshot.errorCount} errored / {data.snapshot.executedCount}{' '}
            executed; {data.snapshot.contributingRunCount} contributing runs.
          </p>
          {!data.evidence.complete && (
            <p
              role="status"
              className="rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]"
            >
              Saved contributor evidence is incomplete. These rows do not fully
              reconcile with the saved calculation. Refresh later; the displayed
              metric remains the saved snapshot.
            </p>
          )}
          {data.rows.length ? (
            <DataTable
              headers={[
                'Run / build',
                'Completed (UTC)',
                'Executed',
                'Failed',
                'Errored',
                'Saved rate',
              ]}
              rows={data.rows.map((row) => ({
                key: row.id,
                cells: [
                  <div key="run" className="flex flex-col gap-1">
                    {row.navigation.available ? (
                      <Link
                        className="text-[var(--primary)] underline"
                        href={`/projects/${projectId}/test-runs/${row.testRunId}?build=${row.executionIndex}`}
                      >
                        {row.testRunName} · Build #{row.executionIndex}
                      </Link>
                    ) : (
                      <span>
                        {row.testRunName} · Build #{row.executionIndex} · Live
                        build unavailable
                      </span>
                    )}
                    {row.navigation.externalUrl?.startsWith(
                      'https://github.com/',
                    ) && (
                      <a
                        className="underline"
                        href={row.navigation.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        GitHub build
                      </a>
                    )}
                  </div>,
                  new Date(row.finishedAt).toISOString(),
                  row.executedCount,
                  row.failedCount,
                  row.errorCount,
                  `${row.failureRate.toFixed(4)}%`,
                ],
              }))}
            />
          ) : (
            <p>No saved contributors for this calculation.</p>
          )}
          {data.pagination.pages > 1 && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <p className="text-sm">
                Page {page} of {data.pagination.pages}
              </p>
              <Button
                variant="outline"
                disabled={page >= data.pagination.pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
          <p className="text-xs text-[var(--muted-foreground)]">
            Counts come from saved calculation evidence. Live builds are used
            only for navigation; deleted builds do not erase the saved rows.
          </p>
        </div>
      )}
    </Modal>
  );
}
