'use client';

import { use } from 'react';
import ProjectGeneralSettings from '@/components/projects/ProjectGeneralSettings';

export default function GeneralPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  return <ProjectGeneralSettings projectId={Number(projectIdStr)} />;
}