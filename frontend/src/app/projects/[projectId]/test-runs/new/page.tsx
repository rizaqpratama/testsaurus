'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { Folder, TestCase, TestSuite } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { listAllByProject } from '@/lib/api/test-cases';
import { testSuitesApi } from '@/lib/api/test-suites';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import TestRunForm from '@/components/test-runs/TestRunForm';
import TestRunTypePicker, {
  type TestRunExecutionMode,
} from '@/components/test-runs/TestRunTypePicker';

export default function NewTestRunPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);

  const [folders, setFolders] = useState<Folder[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [testSuites, setTestSuites] = useState<TestSuite[]>([]);
  const [loading, setLoading] = useState(true);
  const [testCaseLoadStatus, setTestCaseLoadStatus] = useState({
    loaded: 0,
    total: 0,
    complete: true,
  });
  const [executionMode, setExecutionMode] = useState<TestRunExecutionMode | null>(null);

  useEffect(() => {
    Promise.all([
      foldersApi.getTree(pid),
      listAllByProject(pid, { isEmbedded: false }),
      testSuitesApi.list(pid),
    ]).then(([foldersRes, tcRes, suitesRes]) => {
      // Flatten the folder tree into a flat list for the selector
      const flat: Folder[] = [];
      const flatten = (nodes: Folder[]) => {
        nodes.forEach((n) => {
          flat.push(n);
          if (n.children?.length) flatten(n.children);
        });
      };
      flatten(foldersRes.data);
      setFolders(flat);
      setTestCases(tcRes.data);
      setTestCaseLoadStatus({
        loaded: tcRes.data.length,
        total: tcRes.total,
        complete: tcRes.complete,
      });
      setTestSuites(suitesRes.data);
    }).catch(() => {
      setFolders([]);
      setTestCases([]);
      setTestSuites([]);
      setTestCaseLoadStatus({ loaded: 0, total: 0, complete: false });
    }).finally(() => setLoading(false));
  }, [pid]);

  if (executionMode && loading) {
    return (
      <div className="flex justify-center py-16"><Spinner /></div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">
            {executionMode ? `New ${executionMode === 'manual' ? 'Manual' : 'Automated'} Test Run` : 'New Test Run'}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--muted-foreground)]">
            {executionMode
              ? executionMode === 'manual'
                ? 'Choose the test cases your team will execute and record manually.'
                : 'Configure the automation workflow, then choose its test-case scope.'
              : 'Choose how this test run will be executed.'}
          </p>
        </div>
        {executionMode && (
          <Button type="button" variant="outline" onClick={() => setExecutionMode(null)}>
            Change type
          </Button>
        )}
      </div>
      {executionMode ? (
        <TestRunForm
          projectId={pid}
          folders={folders}
          testCases={testCases}
          testSuites={testSuites}
          executionMode={executionMode}
          testCaseLoadStatus={testCaseLoadStatus}
        />
      ) : (
        <TestRunTypePicker onSelect={setExecutionMode} />
      )}
    </div>
  );
}
