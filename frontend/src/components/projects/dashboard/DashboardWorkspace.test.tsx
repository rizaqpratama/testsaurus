import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react';
import DashboardWorkspace from './DashboardWorkspace';
import { dashboardsApi } from '@/lib/api/dashboards';
vi.mock('@/lib/api/dashboards', () => ({
  dashboardsApi: {
    list: vi.fn(),
    catalog: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    reset: vi.fn(),
    remove: vi.fn(),
    select: vi.fn(),
    data: vi.fn(),
  },
}));
vi.mock('@/store', () => ({
  useAppStore: (selector: any) => selector({ currentUser: { id: 1 } }),
}));
vi.mock('@/components/ui/Select', () => ({
  Select: ({ children, value, onValueChange, disabled }: any) => (
    <select
      aria-label="Dashboard"
      value={value}
      disabled={disabled}
      onChange={(e) => onValueChange(e.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectGroup: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => (
    <option value={value}>{children}</option>
  ),
}));
const definition = (id: number, kind = 'personal', canEdit = true) => ({
  id,
  projectId: 1,
  ownerUserId: kind === 'personal' ? 1 : null,
  kind,
  name: kind === 'personal' ? `Personal ${id}` : 'Project Default',
  schemaVersion: 1,
  revision: 1,
  widgets: [],
  capabilities: {
    canEdit,
    canDelete: kind === 'personal',
    canCopy: true,
    canReset: canEdit,
  },
});
const api = vi.mocked(dashboardsApi);
beforeEach(() => {
  vi.clearAllMocks();
  api.list.mockResolvedValue({
    data: {
      dashboards: [definition(1, 'project_default', false), definition(2)],
      selectedDashboardId: 2,
    },
  } as any);
  api.catalog.mockResolvedValue({ data: [] } as any);
  api.select.mockResolvedValue({ data: { dashboardId: 1 } } as any);
});
afterEach(cleanup);
describe('DashboardWorkspace', () => {
  it('restores remembered selection, keeps overview accessible, and publishes no fake metrics', async () => {
    render(<DashboardWorkspace projectId={1} />);
    await screen.findByText('Edit dashboard');
    expect(
      (screen.getByLabelText('Dashboard') as HTMLSelectElement).value,
    ).toBe('2');
    expect(
      screen
        .getByRole('link', { name: 'Project overview' })
        .getAttribute('href'),
    ).toBe('/projects/1');
    fireEvent.click(screen.getByText('Edit dashboard'));
    expect(screen.getByText(/No widgets are available yet/)).toBeTruthy();
    expect(api.data).not.toHaveBeenCalled();
  });
  it('retains a failed revision-conflict draft and cancel restores saved name', async () => {
    api.save.mockRejectedValue(new Error('Dashboard changed'));
    render(<DashboardWorkspace projectId={1} />);
    fireEvent.click(await screen.findByText('Edit dashboard'));
    fireEvent.change(screen.getByLabelText('Dashboard name'), {
      target: { value: 'My draft' },
    });
    fireEvent.click(screen.getByText('Save'));
    await screen.findByText('Dashboard changed');
    expect(
      (screen.getByLabelText('Dashboard name') as HTMLInputElement).value,
    ).toBe('My draft');
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByLabelText('Dashboard name')).toBeNull();
    expect(screen.getByText('Personal 2 · Private')).toBeTruthy();
  });
  it('offers Stay, Discard, and Save before switching a dirty draft', async () => {
    render(<DashboardWorkspace projectId={1} />);
    fireEvent.click(await screen.findByText('Edit dashboard'));
    fireEvent.change(screen.getByLabelText('Dashboard name'), {
      target: { value: 'Draft' },
    });
    fireEvent.change(screen.getByLabelText('Dashboard'), {
      target: { value: '1' },
    });
    expect(screen.getByText('Unsaved dashboard changes')).toBeTruthy();
    expect(api.select).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Stay'));
    expect(screen.getByLabelText('Dashboard name')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Dashboard'), {
      target: { value: '1' },
    });
    fireEvent.click(screen.getByText('Discard and switch'));
    await waitFor(() => expect(api.select).toHaveBeenCalledWith(1, 1));
    await waitFor(() =>
      expect(screen.queryByLabelText('Dashboard name')).toBeNull(),
    );
    expect(screen.queryByText('Edit shared default')).toBeNull();
  });
  it('shows a separate shared-default edit action only when permitted', async () => {
    api.list.mockResolvedValue({
      data: {
        dashboards: [definition(1, 'project_default', true)],
        selectedDashboardId: 1,
      },
    } as any);
    render(<DashboardWorkspace projectId={1} />);
    fireEvent.click(await screen.findByText('Edit shared default'));
    expect(screen.getByText(/Saved changes are visible/)).toBeTruthy();
    expect(screen.queryByText('Delete dashboard')).toBeNull();
  });
  it('creates and selects a private dashboard', async () => {
    api.create.mockResolvedValue({
      data: { ...definition(3), omittedWidgetCount: 0 },
    } as any);
    render(<DashboardWorkspace projectId={1} />);
    fireEvent.click(await screen.findByText('New dashboard'));
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'New private' },
    });
    fireEvent.click(screen.getByText('Create'));
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(1, 'New private', undefined),
    );
    await waitFor(() => expect(api.select).toHaveBeenCalledWith(1, 3));
  });
  it('ignores obsolete project responses after unmount', async () => {
    let resolve: any;
    api.list.mockReturnValueOnce(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const first = render(<DashboardWorkspace projectId={1} />);
    first.unmount();
    render(<DashboardWorkspace projectId={2} />);
    await screen.findByText('Edit dashboard');
    resolve({
      data: { dashboards: [definition(99)], selectedDashboardId: 99 },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Personal 99 · Private')).toBeNull();
  });
});

describe('Widget draft fixtures (not production metrics)', () => {
  it('adds repeated widgets, hides/removes them locally, and cancels without persistence', async () => {
    const fixture = {
      metricKey: 'fixture',
      metricVersion: 1,
      label: 'Fixture',
      requiredScopes: [],
      views: ['number', 'table'],
      defaultWidget: {
        metricKey: 'fixture',
        metricVersion: 1,
        metricConfig: { period: 30 },
        viewKey: 'number',
        viewVersion: 1,
        viewConfig: {},
        title: 'Fixture',
        hidden: false,
        layouts: {
          desktop: { x: 0, y: 0, w: 4, h: 2 },
          tablet: { x: 0, y: 0, w: 3, h: 2 },
          mobile: { x: 0, y: 0, w: 1, h: 2 },
        },
      },
    };
    api.catalog.mockResolvedValue({ data: [fixture] } as any);
    api.data.mockResolvedValue({ data: {} } as any);
    render(<DashboardWorkspace projectId={1} />);
    fireEvent.click(await screen.findByText('Edit dashboard'));
    fireEvent.click(screen.getByText('Add Fixture'));
    fireEvent.click(screen.getByText('Add Fixture'));
    expect(screen.getAllByLabelText('Widget title')).toHaveLength(2);
    fireEvent.click(screen.getAllByText('Hide')[0]);
    expect(screen.getByText('Fixture (hidden)')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Remove widget')[0]);
    expect(screen.getAllByLabelText('Widget title')).toHaveLength(1);
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByLabelText('Widget title')).toBeNull();
    expect(api.save).not.toHaveBeenCalled();
  });
});
