import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  within,
} from '@testing-library/react';
import DashboardWorkspace from './DashboardWorkspace';
import { dashboardsApi } from '@/lib/api/dashboards';
import {
  DashboardSidebarProvider,
  DashboardSidebarSlot,
} from './DashboardSidebarProvider';
vi.mock('@/lib/api/projects', () => ({
  projectsApi: {
    list: vi.fn().mockResolvedValue({
      data: [
        { id: 1, name: 'Testsaurus' },
        { id: 2, name: 'Other project' },
      ],
    }),
    getErrorRateContributors: vi.fn(),
  },
}));
function DashboardHarness({ projectId }: { projectId: number }) {
  return (
    <DashboardSidebarProvider>
      <aside aria-label="Project navigation">
        <DashboardSidebarSlot projectId={projectId} />
      </aside>
      <DashboardWorkspace projectId={projectId} />
    </DashboardSidebarProvider>
  );
}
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
      aria-label={
        ['7', '30', '90', '365', 'custom'].includes(value)
          ? 'Calculation period'
          : ['number', 'line', 'bar', 'table'].includes(value)
            ? 'View'
            : 'Dashboard'
      }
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
  it('groups name typing into one undo step and clears redo after a new edit', async () => {
    render(<DashboardHarness projectId={1} />);
    fireEvent.click(await screen.findByText('Edit dashboard'));
    const input = screen.getByLabelText('Dashboard name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'M' } });
    fireEvent.change(input, { target: { value: 'My dashboard' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(input.value).toBe('Personal 2');
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(input.value).toBe('My dashboard');
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(input.value).toBe('Personal 2');
    fireEvent.change(input, { target: { value: 'Another name' } });
    expect((screen.getByRole('button', { name: 'Redo' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('region', { name: 'Dashboard editing' })).toBeNull();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('restores remembered selection, keeps overview accessible, and publishes no fake metrics', async () => {
    render(<DashboardHarness projectId={1} />);
    await screen.findByText('Edit dashboard');
    expect(
      (screen.getByLabelText('Dashboard') as HTMLSelectElement).value,
    ).toBe('2');
    expect(
      await screen.findByRole('heading', { name: 'Testsaurus Dashboards' }),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Project overview' })).toBeNull();
    expect(
      within(screen.getByRole('complementary')).getByText('New dashboard'),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('main')).queryByText('New dashboard'),
    ).toBeNull();
    expect(
      within(screen.getByRole('main')).queryByLabelText('Dashboard'),
    ).toBeNull();
    fireEvent.click(screen.getByText('Edit dashboard'));
    expect(
      screen.getByText(
        /No widgets are available with your current project permissions/,
      ),
    ).toBeTruthy();
    expect(api.data).not.toHaveBeenCalled();
  });
  it('retains a failed revision-conflict draft and cancel restores saved name', async () => {
    api.save.mockRejectedValue(new Error('Dashboard changed'));
    render(<DashboardHarness projectId={1} />);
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
    render(<DashboardHarness projectId={1} />);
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
    render(<DashboardHarness projectId={1} />);
    fireEvent.click(await screen.findByText('Edit shared default'));
    expect(screen.getByText(/Saved changes are visible/)).toBeTruthy();
    expect(screen.queryByText('Delete dashboard')).toBeNull();
  });
  it('creates and selects a private dashboard', async () => {
    api.create.mockResolvedValue({
      data: { ...definition(3), omittedWidgetCount: 0 },
    } as any);
    render(<DashboardHarness projectId={1} />);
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
    const first = render(<DashboardHarness projectId={1} />);
    first.unmount();
    render(<DashboardHarness projectId={2} />);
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
    render(<DashboardHarness projectId={1} />);
    fireEvent.click(await screen.findByText('Edit dashboard'));
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    fireEvent.click(screen.getByText('Add Fixture'));
    expect(screen.getByRole('dialog', { name: 'Widget settings' })).toBeTruthy();
    fireEvent.click(screen.getByText('Done'));
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    fireEvent.click(screen.getByText('Add Fixture'));
    fireEvent.click(screen.getByText('Done'));
    expect(
      screen.getAllByRole('button', { name: 'Configure Fixture' }),
    ).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByRole('button', { name: 'Configure Fixture' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(screen.getAllByRole('button', { name: 'Configure Fixture' })).toHaveLength(2);
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Configure Fixture' })[0],
    );
    fireEvent.click(screen.getAllByText('Hide')[0]);
    expect(screen.getByText('Fixture (hidden)')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Remove widget')[0]);
    expect(
      screen.getAllByRole('button', { name: 'Configure Fixture' }),
    ).toHaveLength(1);
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByLabelText('Widget title')).toBeNull();
    expect(api.save).not.toHaveBeenCalled();
  });
});

describe('Released Error Rate widget lifecycle', () => {
  it('persists independent widget ID, view, period, name and hidden state through reload, then removes it', async () => {
    const entry = {
      metricKey: 'automation_error_rate',
      metricVersion: 1,
      label: 'Error Rate',
      requiredScopes: ['READ_TEST_RUNS'],
      views: ['number', 'line', 'bar', 'table'],
      defaultWidget: {
        metricKey: 'automation_error_rate',
        metricVersion: 1,
        metricConfig: { period: { kind: 'last_days', days: 30 } },
        viewKey: 'number',
        viewVersion: 1,
        viewConfig: {},
        title: 'Error Rate',
        hidden: false,
        layouts: {
          desktop: { x: 0, y: 0, w: 6, h: 4 },
          tablet: { x: 0, y: 0, w: 6, h: 4 },
          mobile: { x: 0, y: 0, w: 1, h: 4 },
        },
      },
    };
    let saved: any = definition(2);
    api.catalog.mockResolvedValue({ data: [entry] } as any);
    api.list.mockImplementation(
      async () =>
        ({
          data: {
            dashboards: [definition(1, 'project_default', false), saved],
            selectedDashboardId: 2,
          },
        }) as any,
    );
    api.save.mockImplementation(async (_project, id, body) => {
      saved = { ...saved, id, ...body, revision: saved.revision + 1 };
      return { data: saved } as any;
    });
    const snapshot = {
      snapshotId: 1,
      calculatedAt: '2026-10-01T00:10:00.000Z',
      selectedRunCount: 1,
      contributingRunCount: 1,
      executedCount: 10,
      failedCount: 2,
      errorCount: 1,
      failureRate: 30,
    };
    const history = {
      period: {
        from: '2026-10-01T00:00:00.000Z',
        to: '2026-10-04T00:00:00.000Z',
      },
      points: [snapshot],
      latest: snapshot,
      latestOverall: snapshot,
      metadata: {
        retentionDays: 396,
        oldestRetainedAt: snapshot.calculatedAt,
        newestRetainedAt: snapshot.calculatedAt,
        partialHistory: false,
        missingDays: [],
      },
      current: {
        availability: 'ready',
        selectedRunCount: 1,
        calculatedAt: snapshot.calculatedAt,
        selectionsChangedAt: null,
      },
    };
    api.data.mockImplementation(
      async (_p, widgets) =>
        ({
          data: Object.fromEntries(
            widgets.map((w) => [
              w.id,
              {
                status: 'ready',
                data: {
                  kind: 'automation_report',
                  report: { ...snapshot, availability: 'ready' },
                  history,
                },
                fetchedAt: snapshot.calculatedAt,
              },
            ]),
          ),
        }) as any,
    );
    const page = render(<DashboardHarness projectId={1} />);
    fireEvent.click(await screen.findByText('Edit dashboard'));
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    fireEvent.click(screen.getByText('Add Error Rate'));
    expect(screen.getByRole('dialog', { name: 'Widget settings' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('View'), {
      target: { value: 'line' },
    });
    fireEvent.change(screen.getByLabelText('Calculation period'), {
      target: { value: '90' },
    });
    fireEvent.change(screen.getByLabelText('Widget title'), {
      target: { value: 'Reliability trend' },
    });
    fireEvent.change(screen.getByLabelText('Column'), {
      target: { value: '3' },
    });
    fireEvent.change(screen.getByLabelText('Row'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Width (blocks)'), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText('Height (blocks)'), {
      target: { value: '6' },
    });
    fireEvent.click(screen.getByText('Done'));
    fireEvent.change(screen.getByLabelText('Dashboard name'), {
      target: { value: 'My reliability' },
    });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByLabelText('Dashboard name')).toBeNull(),
    );
    const id = saved.widgets[0].id;
    expect(saved.widgets[0].layouts.desktop).toEqual({
      x: 2,
      y: 3,
      w: 5,
      h: 6,
    });
    expect(saved.widgets[0]).toMatchObject({
      viewKey: 'line',
      metricKey: 'automation_error_rate',
      title: 'Reliability trend',
      metricConfig: { period: { kind: 'last_days', days: 90 } },
    });
    page.unmount();
    const reloaded = render(<DashboardHarness projectId={1} />);
    await screen.findByRole('group', { name: /Line chart/ });
    const trend = screen.getByRole('region', { name: 'Reliability trend' });
    expect(trend.style.transform).toBe(`translate3d(${2 * ((window.innerWidth + 16) / 12)}px, 264px, 0)`);
    expect(trend.style.height).toBe('512px');
    expect(parseFloat(trend.style.width)).toBeCloseTo(5 * ((window.innerWidth + 16) / 12) - 16);
    fireEvent.click(screen.getByText('Edit dashboard'));
    fireEvent.click(
      screen.getByRole('button', { name: 'Configure Reliability trend' }),
    );
    expect(
      (screen.getByLabelText('Widget title') as HTMLInputElement).value,
    ).toBe('Reliability trend');
    expect(
      (screen.getByLabelText('Calculation period') as HTMLSelectElement).value,
    ).toBe('90');
    fireEvent.click(screen.getByText('Hide'));
    fireEvent.click(screen.getByText('Done'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(saved.widgets[0].hidden).toBe(true));
    await waitFor(() => expect(screen.queryByText('Save')).toBeNull());
    expect(saved.widgets[0].id).toBe(id);
    reloaded.unmount();
    render(<DashboardHarness projectId={1} />);
    fireEvent.click(await screen.findByText('Edit dashboard'));
    fireEvent.click(
      screen.getByRole('button', { name: 'Configure Reliability trend' }),
    );
    fireEvent.click(screen.getByText('Remove widget'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(saved.widgets).toHaveLength(0));
  });
});
