'use client';

import { useState, useEffect } from 'react';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCase } from '@/types';
import TestCaseDetail from '@/components/test-cases/TestCaseDetail';
import Spinner from '@/components/ui/Spinner';

function XIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

interface SplitViewPanelProps {
  testCaseId: number;
  width: number;
  onClose: () => void;
}

export default function SplitViewPanel({ testCaseId, width, onClose }: SplitViewPanelProps) {
  const [testCase, setTestCase] = useState<TestCase | null>(null);

  useEffect(() => {
    setTestCase(null);
    testCasesApi.get(testCaseId).then((r) => setTestCase(r.data));
  }, [testCaseId]);

  return (
    <div
      className="flex flex-col border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shrink-0 overflow-hidden"
      style={{ width }}
    >
      <div className="flex items-center justify-between px-4 h-10 border-b border-gray-200 dark:border-gray-700 shrink-0">
        <span className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
          Split View
        </span>
        <button
          onClick={onClose}
          className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 rounded transition-colors"
          title="Close split view"
        >
          <XIcon />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {!testCase ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
            <TestCaseDetail testCase={testCase} projectId={testCase.projectId} />
          </div>
        )}
      </div>
    </div>
  );
}
