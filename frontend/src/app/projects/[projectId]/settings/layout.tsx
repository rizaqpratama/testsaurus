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
    <div className="mx-auto max-w-6xl bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div className="mb-8">
        <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">
          {projectName}
        </h1>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Configure settings for this project.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="self-start rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4 lg:sticky lg:top-6">
          <ProjectSettingsSidebar projectId={projectId} />
        </aside>
        <main>{children}</main>
      </div>
    </div>
  );
}
