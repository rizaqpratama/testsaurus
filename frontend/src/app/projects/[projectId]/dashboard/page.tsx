'use client';
import { useParams } from 'next/navigation';
import DashboardWorkspace from '@/components/projects/dashboard/DashboardWorkspace';
export default function DashboardPage() {
  const { projectId } = useParams<{ projectId: string }>();
  return <DashboardWorkspace key={projectId} projectId={Number(projectId)} />;
}
