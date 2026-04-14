'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FileText, Folder, X } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useAppStore } from '@/store';
import { cn } from '@/lib/utils';

function getTabIcon(type: string) {
  if (type === 'test-case') {
    return <FileText className="size-3 shrink-0" />;
  }
  if (type === 'folder') {
    return <Folder className="size-3 shrink-0" />;
  }
  return null;
}

function isTestCaseTab(tab: { type: string; path: string }) {
  return tab.type === 'test-case' || /\/test-cases\/\d+$/.test(tab.path);
}

export default function TabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { tabs, activeTabId, closeTab, closeAllTestCaseTabs, setActiveTab } = useAppStore();
  const hasTestCaseTabs = tabs.some(isTestCaseTab);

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
              data-testid={`tab-${tab.id}`}
            >
              <span className={cn('text-gray-400 dark:text-gray-500', isActive && 'text-indigo-500 dark:text-indigo-400')}>
                {getTabIcon(tab.type)}
              </span>
              <span className="truncate">{tab.title}</span>
              <Button
                variant="ghost"
                size="icon-xs"
                className={cn(
                  'ml-0.5 shrink-0 rounded-sm',
                  isActive
                    ? 'text-muted-foreground hover:text-foreground'
                    : 'text-transparent group-hover:text-muted-foreground hover:!text-foreground',
                )}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                title="Close tab"
                data-testid={`tab-${tab.id}-close`}
                aria-label={`Close ${tab.title} tab`}
              >
                <X className="size-3" />
              </Button>
            </div>
          );
        })}
      </div>
      {hasTestCaseTabs ? (
        <div className="ml-2 flex shrink-0 items-center pb-1">
          <Button
            variant="subtle"
            size="sm"
            onClick={() => closeAllTestCaseTabs()}
            title="Close all test case tabs"
            data-testid="close-all-tabs"
          >
            Close all
          </Button>
        </div>
      ) : null}
    </div>
  );
}
