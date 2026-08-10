import TestCaseSidebar from '@/components/test-cases/TestCaseSidebar';

/**
 * Shared shell for the two screens that browse the folder tree — the tree/bulk-ops
 * screen and the single-folder view.
 *
 * They used to be sibling segments with a layout each. Next.js swaps the whole
 * subtree when the segment changes, so opening a test case from a folder page
 * remounted the sidebar and threw away its expansion state, its search text and
 * its fetched suites. A route group keeps the URLs identical and the sidebar mounted.
 */
export default async function FolderTreeLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return (
    <div className="flex h-full overflow-hidden">
      <TestCaseSidebar projectId={Number(projectId)} />
      <div className="flex-1 overflow-y-auto min-w-0">{children}</div>
    </div>
  );
}
