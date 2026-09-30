'use client';

import { use } from 'react';
import ProjectJobPlansSettings from '@/components/projects/ProjectJobPlansSettings';

export default function ProjectJobPlansPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  return <ProjectJobPlansSettings projectId={Number(projectIdStr)} />;
}
