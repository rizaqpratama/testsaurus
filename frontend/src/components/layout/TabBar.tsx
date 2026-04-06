'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAppStore } from '@/store';
import { cn } from '@/lib/utils';

function XIcon() {
  return (
    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

function getTabIcon(type: string) {
  if (type === 'test-case') {
    return (
      <svg className="w-3 h-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    );
  }
  if (type === 'folder') {
    return (
      <svg className="w-3 h-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
      </svg>
    );
  }
  return null;
}

export default function TabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { tabs, activeTabId, closeTab, closeTabsByType, setActiveTab } = useAppStore();
  const hasTestCaseTabs = tabs.some((tab) => tab.type === 'test-case');

  // Sync active tab with current pathname
  useEffect(() => {
    const match = tabs.find((t) => t.path === pathname);
    if (match && match.id !== activeTabId) {
      setActiveTab(match.id);
    }
  }, [pathname, tabs, activeTabId, setActiveTab]);

  if (tabs.length === 0) return null;

  return (
    <div className="flex items-end border-b border-gray-200 bg-gray-50 px-1 dark:border-gray-700 dark:bg-gray-900 shrink-0 h-9">
      <div className="flex min-w-0 flex-1 items-end gap-px overflow-x-auto">
        {tabs.map((tab) => {
          const isActive = tab.path === pathname;
          return (
            <div
              key={tab.id}
              className={cn(
                'group flex items-center gap-1.5 px-2.5 h-8 text-xs rounded-t border border-b-0 cursor-pointer shrink-0 max-w-[200px] select-none transition-colors',
                isActive
                  ? 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100'
                  : 'bg-transparent border-transparent text-gray-500 dark:text-gray-400 hover:bg-white/60 dark:hover:bg-gray-800/60 hover:text-gray-700 dark:hover:text-gray-200',
              )}
              onClick={() => router.push(tab.path)}
            >
              <span className={cn('text-gray-400 dark:text-gray-500', isActive && 'text-indigo-500 dark:text-indigo-400')}>
                {getTabIcon(tab.type)}
              </span>
              <span className="truncate">{tab.title}</span>
              <button
                className={cn(
                  'ml-0.5 p-0.5 rounded transition-colors shrink-0',
                  isActive
                    ? 'text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'
                    : 'text-transparent group-hover:text-gray-400 hover:!text-gray-700 dark:hover:!text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700',
                )}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                title="Close tab"
              >
                <XIcon />
              </button>
            </div>
          );
        })}
      </div>
      {hasTestCaseTabs ? (
        <div className="ml-2 flex shrink-0 items-center pb-1">
          <button
            className="h-7 rounded-md border border-transparent px-2 text-xs font-medium text-gray-500 transition-colors hover:border-gray-200 hover:bg-white hover:text-gray-700 dark:text-gray-400 dark:hover:border-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
            onClick={() => closeTabsByType('test-case')}
            title="Close all test case tabs"
          >
            Close all
          </button>
        </div>
      ) : null}
    </div>
  );
}
