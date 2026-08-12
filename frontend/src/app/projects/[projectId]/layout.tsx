import ActiveProjectSync from '@/components/projects/ActiveProjectSync';

/**
 * Wraps every project route so the store always knows which project the user
 * is in, even when they arrive by URL rather than by clicking through.
 */
export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return (
    <>
      <ActiveProjectSync projectId={Number(projectId)} />
      {children}
    </>
  );
}
