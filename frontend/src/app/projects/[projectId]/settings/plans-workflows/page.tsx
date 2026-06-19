'use client';

import { use } from 'react';
import ProjectPlansAndWorkflowsSettings from '@/components/projects/ProjectPlansAndWorkflowsSettings';

export default function PlansAndWorkflowsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  return <ProjectPlansAndWorkflowsSettings projectId={Number(projectIdStr)} />;
}
