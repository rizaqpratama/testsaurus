import TestCaseSidebar from '@/components/test-cases/TestCaseSidebar';

export default async function TestCasesLayout({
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
