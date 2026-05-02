import { notFound } from 'next/navigation';
import { projectsApi } from '@/lib/api/projects';
import ProjectSettingsSidebar from '@/components/projects/ProjectSettingsSidebar';

export default async function ProjectSettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId: projectIdStr } = await params;
  const projectId = Number(projectIdStr);

  if (isNaN(projectId)) {
    notFound();
  }

  let projectName = 'Project';
  try {
    const res = await projectsApi.get(projectId);
    projectName = res.data.name ?? 'Project';
  } catch {
    // fallback to "Project" — will be redirected if truly not found
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-[var(--foreground)]">{projectName}</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">
          Configure settings for this project.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6">
        <aside className="lg:sticky lg:top-6 self-start rounded-lg border border-[var(--border)] bg-[var(--card)] p-3">
          <ProjectSettingsSidebar projectId={projectId} />
        </aside>
        <main>{children}</main>
      </div>
    </div>
  );
}