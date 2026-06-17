'use client';

import { use } from 'react';
import ProjectGithubSettings from '@/components/projects/ProjectGithubSettings';

export default function GithubPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  return <ProjectGithubSettings projectId={Number(projectIdStr)} />;
}
