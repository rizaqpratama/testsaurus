'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FileText, Folder, X } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useAppStore } from '@/store';
import { allowAppNavigation } from '@/lib/navigation-guard';
import { cn } from '@/lib/cn';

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
    <div className="flex items-end border-b border-[var(--border)] bg-[var(--surface-300)] dark:bg-[var(--surface-300)] px-1 shrink-0 h-9">
      <div className="flex min-w-0 flex-1 items-end gap-px overflow-x-auto">
        {tabs.map((tab) => {
          const isActive = tab.path === pathname;
          return (
            <div
              key={tab.id}
              className={cn(
                'group flex items-center gap-1.5 px-2.5 h-8 text-xs rounded-t border border-b-0 cursor-pointer shrink-0 max-w-[200px] select-none transition-colors',
                isActive
                  ? 'bg-[var(--background)] border-[var(--border)] text-[var(--foreground)]'
                  : 'bg-transparent border-transparent text-[var(--muted-foreground)] hover:bg-[var(--surface-200)]/60 hover:text-[var(--foreground)]',
              )}
              onClick={() => { if (allowAppNavigation(tab.path)) router.push(tab.path); }}
              data-testid={`tab-${tab.id}`}
            >
              <span className={cn('text-[var(--muted-foreground)]', isActive && 'text-[#f54e00]')}>
                {getTabIcon(tab.type)}
              </span>
              <span className="truncate">{tab.title}</span>
              <Button
                variant="ghost"
                size="icon-xs"
                className={cn(
                  'ml-0.5 shrink-0 rounded-sm',
                  isActive
                    ? 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    : 'text-transparent group-hover:text-[var(--muted-foreground)] hover:!text-[var(--foreground)]',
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
            variant="ghost"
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
