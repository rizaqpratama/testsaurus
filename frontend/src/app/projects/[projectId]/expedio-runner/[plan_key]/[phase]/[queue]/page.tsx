'use client';

import { useParams } from 'next/navigation';

export default function QueuePage() {
  const params = useParams<{
    plan_key: string;
  }>();
  const buildKey = decodeURIComponent(params.plan_key);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.25] text-[var(--ink)]">
        Plan: {buildKey}
      </h2>
      <p className="mt-2 text-[var(--body-md)] text-[var(--muted)]">
        Select a job from the sidebar to view details.
      </p>
    </div>
  );
}
