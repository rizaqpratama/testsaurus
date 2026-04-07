'use client';

import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function MembersPageRedirect({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const router = useRouter();

  useEffect(() => {
    router.replace(`/projects/${projectId}/settings#members`);
  }, [projectId, router]);

  return <div className="p-8 text-gray-400">Redirecting to Project Settings…</div>;
}

