import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ProjectDashboardDefinition } from '@testsaurus/shared';
import DashboardHeaderControls, { type DashboardHeaderControlsProps } from './DashboardHeaderControls';

const dashboard: ProjectDashboardDefinition = {
  id: 2, projectId: 1, ownerUserId: 1, name: 'My dashboard', kind: 'personal',
  schemaVersion: 1, revision: 1, widgets: [],
  capabilities: { canEdit: true, canDelete: true, canCopy: true, canReset: true },
};
function props(overrides: Partial<DashboardHeaderControlsProps> = {}): DashboardHeaderControlsProps {
  return {
    list: { dashboards: [dashboard], selectedDashboardId: 2 },
    selected: 2, current: dashboard, busy: false, editing: false,
    onSelect: vi.fn(), onNew: vi.fn(), onCopy: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(),
    ...overrides,
  };
}
async function openActions() {
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Dashboard actions' }), { button: 0, ctrlKey: false, pointerId: 1 });
  await screen.findByRole('menu');
}
afterEach(cleanup);
describe('Dashboard header controls', () => {
  it('keeps secondary actions in a menu and returns keyboard focus when dismissed', async () => {
    render(<DashboardHeaderControls {...props()} />);
    expect(screen.queryByText('New dashboard')).toBeNull();
    expect(screen.queryByText('Copy dashboard')).toBeNull();
    const trigger = screen.getByRole('button', { name: 'Dashboard actions' });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const menu = await screen.findByRole('menu');
    expect(screen.getByRole('menuitem', { name: 'New dashboard' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Copy dashboard' })).toBeTruthy();
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
  it('switches dashboards using the header selector', async () => {
    const onSelect = vi.fn();
    render(<DashboardHeaderControls {...props({ onSelect, list: {
      dashboards: [{ ...dashboard, id: 1, name: 'Project Default', kind: 'project_default' }, dashboard],
      selectedDashboardId: 2,
    } })} />);
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Dashboard' }), { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'Project Default · Shared dashboard' }));
    expect(onSelect).toHaveBeenCalledWith(1);
  });
  it('preserves copy and delete permissions for a read-only shared dashboard', async () => {
    render(<DashboardHeaderControls {...props({ current: {
      ...dashboard, kind: 'project_default', capabilities: { canEdit: false, canDelete: false, canCopy: false, canReset: false },
    } })} />);
    expect(screen.queryByRole('button', { name: 'Edit dashboard' })).toBeNull();
    await openActions();
    expect(screen.getByRole('menuitem', { name: 'New dashboard' }).getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.getByRole('menuitem', { name: 'Copy dashboard' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByRole('menuitem', { name: 'Delete dashboard' })).toBeNull();
  });
  it('disables New and Copy at the 20-private-dashboard limit', async () => {
    render(<DashboardHeaderControls {...props({ list: {
      dashboards: Array.from({ length: 20 }, (_, id) => ({ ...dashboard, id })), selectedDashboardId: 2,
    } })} />);
    await openActions();
    for (const name of ['New dashboard', 'Copy dashboard']) {
      expect(screen.getByRole('menuitem', { name }).getAttribute('aria-disabled')).toBe('true');
    }
  });
  it('disables selection and all header actions while a request is pending', () => {
    render(<DashboardHeaderControls {...props({ busy: true })} />);
    for (const name of ['Edit dashboard', 'Dashboard actions']) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.getByRole('combobox', { name: 'Dashboard' }).getAttribute('data-disabled')).not.toBeNull();
  });
});
