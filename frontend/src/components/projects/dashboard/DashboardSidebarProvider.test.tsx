import { useEffect } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import {
  DashboardSidebarProvider,
  DashboardSidebarSlot,
  usePublishDashboardSidebar,
} from './DashboardSidebarProvider';
import DashboardSidebarControls from './DashboardSidebarControls';
let currentUserId = 1;
vi.mock('@/store', () => ({
  useAppStore: (selector: any) =>
    selector({ currentUser: { id: currentUserId } }),
}));
function Publisher({ owner, label }: { owner: string; label: string }) {
  const publish = usePublishDashboardSidebar();
  useEffect(() => {
    publish(owner, {
      projectId: 1,
      userId: 1,
      expanded: <p>{label}</p>,
      collapsed: <p>{label} compact</p>,
    });
    return () => publish(owner, null);
  }, [publish, owner, label]);
  return null;
}
afterEach(() => {
  cleanup();
  currentUserId = 1;
});
describe('Scoped dashboard sidebar presentation', () => {
  it('hides presentation from another project or authenticated user and clears it on unmount', () => {
    const tree = (projectId: number, show = true) => (
      <DashboardSidebarProvider>
        {show && <Publisher owner="session" label="Private choice" />}
        <DashboardSidebarSlot projectId={projectId} />
      </DashboardSidebarProvider>
    );
    const view = render(tree(1));
    expect(screen.getByText('Private choice')).toBeTruthy();
    view.rerender(tree(2));
    expect(screen.queryByText('Private choice')).toBeNull();
    currentUserId = 2;
    view.rerender(tree(1));
    expect(screen.queryByText('Private choice')).toBeNull();
    currentUserId = 1;
    view.rerender(tree(1, false));
    expect(screen.queryByText('Private choice')).toBeNull();
  });
  it('does not let an obsolete owner clear the current session controls', () => {
    const tree = (old: boolean) => (
      <DashboardSidebarProvider>
        {old && <Publisher owner="old" label="Old controls" />}
        <Publisher owner="current" label="Current controls" />
        <DashboardSidebarSlot projectId={1} />
      </DashboardSidebarProvider>
    );
    const view = render(tree(true));
    expect(screen.getByText('Current controls')).toBeTruthy();
    view.rerender(tree(false));
    expect(screen.getByText('Current controls')).toBeTruthy();
  });
  it('keeps selection and management available in the collapsed sidebar menu', async () => {
    const select = vi.fn(),
      create = vi.fn();
    const current = {
      id: 2,
      kind: 'personal',
      name: 'Private dashboard',
      capabilities: { canEdit: true, canDelete: true, canCopy: true },
    } as any;
    render(
      <DashboardSidebarControls
        compact
        list={{
          dashboards: [
            {
              ...current,
              id: 1,
              name: 'Project Default',
              kind: 'project_default',
            },
            current,
          ],
          selectedDashboardId: 2,
        }}
        selected={2}
        current={current}
        busy={false}
        editing={false}
        onSelect={select}
        onNew={create}
        onCopy={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
      />,
    );
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Dashboard choices and actions' }),
      { button: 0, ctrlKey: false, pointerId: 1 },
    );
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Project Default · Shared' }),
    );
    expect(select).toHaveBeenCalledWith(1);
  });
});
