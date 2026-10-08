'use client';
import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { useAppStore } from '@/store';
interface SidebarContent {
  owner: string;
  projectId: number;
  userId: number | undefined;
  expanded: ReactNode;
  collapsed: ReactNode;
}
type Publish = (
  owner: string,
  value: Omit<SidebarContent, 'owner'> | null,
) => void;
const ContentContext = createContext<SidebarContent | null>(null);
const PublishContext = createContext<Publish | null>(null);
/** Session-only presentation bridge. Dashboard state and actions remain owned by the page. */
export function DashboardSidebarProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [content, setContent] = useState<SidebarContent | null>(null);
  const publish = useCallback<Publish>(
    (owner, value) =>
      setContent((current) =>
        value ? { ...value, owner } : current?.owner === owner ? null : current,
      ),
    [],
  );
  return (
    <PublishContext.Provider value={publish}>
      <ContentContext.Provider value={content}>
        {children}
      </ContentContext.Provider>
    </PublishContext.Provider>
  );
}
export function usePublishDashboardSidebar() {
  const publish = useContext(PublishContext);
  if (!publish) throw new Error('Dashboard sidebar provider is required');
  return publish;
}
export function DashboardSidebarSlot({
  projectId,
  compact = false,
}: {
  projectId: number;
  compact?: boolean;
}) {
  const content = useContext(ContentContext);
  const userId = useAppStore((s) => s.currentUser?.id);
  if (!content || content.projectId !== projectId || content.userId !== userId)
    return null;
  return (
    <div
      className={
        compact ? '' : 'ml-2 border-l border-[var(--border)] py-2 pl-3'
      }
    >
      {compact ? content.collapsed : content.expanded}
    </div>
  );
}
