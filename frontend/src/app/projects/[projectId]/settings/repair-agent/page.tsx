import ProjectRepairAgentSettings from '@/components/projects/ProjectRepairAgentSettings';

export default async function RepairAgentPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
    <header><h2 className="font-display text-[var(--display-sm)] font-normal text-[var(--ink)]">Repair agent</h2><p className="mt-2 text-[var(--body-md)] text-[var(--body)]">Configure background automation repairs and draft PR publishing for this project.</p></header>
    <ProjectRepairAgentSettings projectId={Number(projectId)} />
  </section>;
}
