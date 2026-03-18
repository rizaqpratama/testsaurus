'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { Project, ProjectStats } from '@/types';
import { projectsApi } from '@/lib/api/projects';
import Spinner from '@/components/ui/Spinner';
import ProjectDashboard from '@/components/projects/ProjectDashboard';

export default function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);

  const [project, setProject] = useState<Project | null>(null);
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    Promise.all([projectsApi.get(pid), projectsApi.getStats(pid)])
      .then(([pRes, sRes]) => {
        setProject(pRes.data);
        setStats(sRes.data);
      })
      .catch(() => setError(true));
  }, [pid]);

  if (error) {
    return (
      <div className="flex justify-center py-16 text-sm text-red-600">
        Failed to load project dashboard.
      </div>
    );
  }

  if (!project || !stats) {
    return <div className="flex justify-center py-16"><Spinner /></div>;
  }

  return <ProjectDashboard project={project} stats={stats} />;
}
