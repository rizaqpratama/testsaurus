'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { AutomationFailureRate, Project, ProjectStats } from '@/types';
import { projectsApi } from '@/lib/api/projects';
import Spinner from '@/components/ui/Spinner';
import ProjectDashboard from '@/components/projects/ProjectDashboard';

export default function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);

  const [project, setProject] = useState<Project | null>(null);
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [failureRate, setFailureRate] = useState<AutomationFailureRate | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    Promise.all([projectsApi.get(pid), projectsApi.getStats(pid), projectsApi.getAutomationFailureRate(pid).catch(() => null)])
      .then(([pRes, sRes, rateRes]) => {
        setProject(pRes.data);
        setStats(sRes.data);
        setFailureRate(rateRes?.data ?? null);
      })
      .catch(() => setError(true));
  }, [pid]);

  if (error) {
    return (
      <div className="flex justify-center py-16 text-sm text-[var(--destructive)]">
        Failed to load project dashboard.
      </div>
    );
  }

  if (!project || !stats) {
    return <div className="flex justify-center py-16"><Spinner /></div>;
  }

  return <ProjectDashboard project={project} stats={stats} failureRate={failureRate} />;
}
