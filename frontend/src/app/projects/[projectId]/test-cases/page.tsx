'use client';

import { useState, useEffect } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { foldersApi } from '@/lib/api/folders';
import { projectsApi } from '@/lib/api/projects';
import { testSuitesApi } from '@/lib/api/test-suites';
import { useAppStore } from '@/store';
import type { Folder } from '@/types';
import ProjectTree from '@/components/test-cases/ProjectTree';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';

export default function TestCasesPage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const { selectedTestSuiteIds } = useAppStore();

  const [folders, setFolders] = useState<Folder[]>([]);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [projectName, setProjectName] = useState('Project');
  const [loading, setLoading] = useState(true);
  const [generateOpen, setGenerateOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    // Determine selected suite
    let suiteId: number | undefined = selectedTestSuiteIds[projectId];
    if (!suiteId) {
      const suitesRes = await testSuitesApi.list(projectId);
      const defaultSuite = suitesRes.data.find((s) => s.isDefault);
      suiteId = defaultSuite?.id;
    }
    Promise.all([
      foldersApi.getTree(projectId, suiteId),
      foldersApi.getTestCaseCounts(projectId),
      // Falls back to the "Project" placeholder rather than failing the whole page.
      projectsApi.get(projectId).catch(() => null),
    ]).then(([foldersRes, countsRes, projectRes]) => {
      setFolders(foldersRes.data);
      setCounts(countsRes.data);
      if (projectRes?.data?.name) setProjectName(projectRes.data.name);
      setLoading(false);
    });
  };

  useEffect(() => {
    load();
  }, [projectId, selectedTestSuiteIds]);

  const suiteId = selectedTestSuiteIds[projectId];
  const totalTestCases = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--foreground)]">{projectName}</h1>
          {!loading && (
            <p className="text-sm text-[var(--muted-foreground)]">
              {totalTestCases} test case{totalTestCases !== 1 ? 's' : ''} across{' '}
              {folders.length} folder{folders.length !== 1 ? 's' : ''}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}/cucumber-import`}>
            <Button size="sm" variant="secondary">Import from Cucumber Studio</Button>
          </Link>
          {/* Sits with its peers rather than inside the tree — it creates test
              cases for the project, like the two buttons either side of it. */}
          <Button size="sm" variant="secondary" onClick={() => setGenerateOpen(true)}>
            <Sparkles className="size-3.5" />
            Generate
          </Button>
          <Link href={`/projects/${projectId}/test-cases/new`}>
            <Button size="sm" variant="cta">
              <Plus className="size-3.5" />
              New Test Case
            </Button>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="bg-[var(--card)] rounded-lg border border-[var(--border)] p-3 min-h-48 flex justify-center items-center">
          <Spinner />
        </div>
      ) : (
        /* ProjectTree renders its own pair of cards — the filter controls and
           the tree are one state machine, so they stay in one component. */
        <ProjectTree
          folders={folders}
          counts={counts}
          projectId={projectId}
          onRefresh={load}
          onCountsChanged={setCounts}
        />
      )}

      <GenerateFromJiraModal
        open={generateOpen}
        onClose={() => { setGenerateOpen(false); load(); }}
        projectId={projectId}
      />
    </div>
  );
}
