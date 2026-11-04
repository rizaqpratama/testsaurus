import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  within,
} from '@testing-library/react';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import DashboardWorkspace from './DashboardWorkspace';
import { dashboardsApi } from '@/lib/api/dashboards';
import { allowAppNavigation } from '@/lib/navigation-guard';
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
    <>
      <aside aria-label="Project navigation">

      </aside>
      <DashboardWorkspace projectId={projectId} />
    </>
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
  SelectItem: ({ children, value, textValue }: any) => (
    <option value={value}>{textValue ?? children}</option>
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
async function editDashboard() {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit dashboard' }));
}
async function dashboardAction(name: string) {
  fireEvent.pointerDown(await screen.findByRole('button', { name: 'Dashboard actions' }), {
    button: 0, ctrlKey: false, pointerId: 1,
  });
  fireEvent.click(await screen.findByRole('menuitem', { name }));
}
describe('DashboardWorkspace', () => {
  it('protects unsaved dashboard changes when navigating to calculation details', async () => {
    const previousConfirm = window.confirm;
    const confirm = vi.fn(() => false);
    window.confirm = confirm;
    try {
      render(<DashboardHarness projectId={1} />);
      await editDashboard();
      fireEvent.change(screen.getByLabelText('Dashboard name'), { target: { value: 'Unsaved dashboard' } });
      expect(allowAppNavigation('/projects/1/dashboard/error-rate/146')).toBe(false);
      expect(confirm).toHaveBeenCalledWith('Discard unsaved dashboard changes and leave?');
      confirm.mockReturnValue(true);
      expect(allowAppNavigation('/projects/1/dashboard/error-rate/146')).toBe(true);
    } finally {
      window.confirm = previousConfirm;
    }
  });
  it.each(['personal', 'project_default'])('offers a single header action for an editable %s dashboard', async (kind) => {
    api.list.mockResolvedValue({ data: { dashboards: [definition(2, kind)], selectedDashboardId: 2 } } as any);
    render(<DashboardHarness projectId={1} />);
    const main = within(await screen.findByRole('main'));
    expect(main.queryByRole('region', { name: 'Dashboard editing' })).toBeNull();
    expect(main.getAllByRole('button', { name: 'Edit dashboard' })).toHaveLength(1);
    expect(main.queryByRole('button', { name: 'Add widget' })).toBeNull();
    fireEvent.click(main.getByRole('button', { name: 'Edit dashboard' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('region', { name: 'Dashboard editing' })).toBeTruthy();
    expect(api.save).not.toHaveBeenCalled();
  });
  it.each([
    { kind: 'personal', canEdit: false, schemaVersion: 1 },
    { kind: 'project_default', canEdit: false, schemaVersion: 1 },
    { kind: 'personal', canEdit: true, schemaVersion: 2 },
  ])('hides the header editor action for a restricted dashboard: %o', async ({ kind, canEdit, schemaVersion }) => {
    api.list.mockResolvedValue({ data: { dashboards: [{ ...definition(2, kind, canEdit), schemaVersion }], selectedDashboardId: 2 } } as any);
    render(<DashboardHarness projectId={1} />);
    await screen.findByRole('main');
    expect(within(screen.getByRole('main')).queryByRole('button', { name: 'Edit dashboard' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Dashboard editing' })).toBeNull();
  });
  it.each(['Close', 'Escape'])('closing the picker after entering the editor with %s leaves an unchanged, unsaved draft', async (method) => {
    render(<DashboardHarness projectId={1} />);
    await editDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    const dialog = screen.getByRole('dialog', { name: 'Add widget' });
    if (method === 'Escape') fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
    else fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('No changes')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(within(screen.getByRole('main')).getByRole('button', { name: 'Edit dashboard' })).toBeTruthy();
    expect(api.save).not.toHaveBeenCalled();
    expect(api.data).not.toHaveBeenCalled();
  });
  it('groups name typing into one undo step and clears redo after a new edit', async () => {
    render(<DashboardHarness projectId={1} />);
    await editDashboard();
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
    await screen.findByRole('button', { name: 'Edit dashboard' });
    expect(
      (screen.getByLabelText('Dashboard') as HTMLSelectElement).value,
    ).toBe('2');
    expect(
      await screen.findByRole('heading', { name: 'Testsaurus Dashboards' }),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Project overview' })).toBeNull();
    expect(within(screen.getByRole('complementary')).queryByLabelText('Dashboard')).toBeNull();
    expect(within(screen.getByRole('complementary')).queryByRole('button')).toBeNull();
    expect(within(screen.getByRole('main')).getByLabelText('Dashboard')).toBeTruthy();
    expect(screen.queryByText('New dashboard')).toBeNull();
    expect(screen.queryByText('Copy dashboard')).toBeNull();
    await editDashboard();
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
    await editDashboard();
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
    expect((screen.getByLabelText('Dashboard') as HTMLSelectElement).value).toBe('2');
  });
  it('offers Stay, Discard, and Save before switching a dirty draft', async () => {
    render(<DashboardHarness projectId={1} />);
    await editDashboard();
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
    await editDashboard();
    expect(screen.getByText(/Saved changes are visible/)).toBeTruthy();
    expect(screen.queryByText('Delete dashboard')).toBeNull();
  });
  it('creates and selects a private dashboard', async () => {
    api.create.mockResolvedValue({
      data: { ...definition(3), omittedWidgetCount: 0 },
    } as any);
    render(<DashboardHarness projectId={1} />);
    await dashboardAction('New dashboard');
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'New private' },
    });
    fireEvent.click(screen.getByText('Create'));
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(1, 'New private', undefined),
    );
    await waitFor(() => expect(api.select).toHaveBeenCalledWith(1, 3));
  });
  it('copies the selected dashboard from the header menu and selects the copy', async () => {
    api.create.mockResolvedValue({ data: { ...definition(3), omittedWidgetCount: 0 } } as any);
    render(<DashboardHarness projectId={1} />);
    await dashboardAction('Copy dashboard');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Personal 2 copy');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith(1, 'Personal 2 copy', 2));
    await waitFor(() => expect(api.select).toHaveBeenCalledWith(1, 3));
  });
  it('keeps management disabled while editing and restores it after cancellation', async () => {
    render(<DashboardHarness projectId={1} />);
    await editDashboard();
    expect((screen.getByRole('button', { name: 'Dashboard actions' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Dashboard') as HTMLSelectElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect((screen.getByRole('button', { name: 'Dashboard actions' }) as HTMLButtonElement).disabled).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
  });
  it('deletes a private dashboard through the header menu confirmation', async () => {
    api.remove.mockResolvedValue({ data: null } as any);
    render(<DashboardHarness projectId={1} />);
    await dashboardAction('Delete dashboard');
    expect(screen.getByText('Delete private dashboard?')).toBeTruthy();
    expect(api.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(1, 2, 1));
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
    await screen.findByRole('button', { name: 'Edit dashboard' });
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
    await editDashboard();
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
  it('enforces the 30-widget limit, including hidden widgets', async () => {
    const widget = {
      id: 'existing', metricKey: 'fixture', metricVersion: 1, metricConfig: {},
      title: 'Fixture', hidden: true, viewKey: 'number', viewVersion: 1, viewConfig: {},
      layouts: { desktop: { x: 0, y: 0, w: 4, h: 2 }, tablet: { x: 0, y: 0, w: 3, h: 2 }, mobile: { x: 0, y: 0, w: 1, h: 2 } },
    };
    const widgets = Array.from({ length: 29 }, (_, i) => ({ ...widget, id: `existing-${i}` }));
    api.list.mockResolvedValue({ data: { dashboards: [{ ...definition(2), widgets }], selectedDashboardId: 2 } } as any);
    api.catalog.mockResolvedValue({ data: [{ metricKey: 'fixture', metricVersion: 1, label: 'Fixture', requiredScopes: [], views: ['number'], defaultWidget: widget }] } as any);
    api.data.mockResolvedValue({ data: {} } as any);
    render(<DashboardHarness projectId={1} />);
    await editDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    expect(screen.getByText('29/30 widgets')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Fixture' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    expect(screen.getByText(/30\/30 widgets/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Add Fixture' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close dialog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    expect(screen.getByText('29/30 widgets')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Add Fixture' }) as HTMLButtonElement).disabled).toBe(false);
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
    await editDashboard();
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
    await editDashboard();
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
    await editDashboard();
    fireEvent.click(
      screen.getByRole('button', { name: 'Configure Reliability trend' }),
    );
    fireEvent.click(screen.getByText('Remove widget'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(saved.widgets).toHaveLength(0));
  });
});


describe('Filter-based Pie Chart lifecycle', () => {
  const entry = {
    metricKey: 'test_case_filter_pie', metricVersion: 1, label: 'Pie Chart', requiredScopes: ['READ_TEST_CASES'], views: ['pie'],
    defaultWidget: {
      metricKey: 'test_case_filter_pie', metricVersion: 1,
      metricConfig: { segments: [{ id: 'all', label: 'All test cases', filter: {} }] },
      viewKey: 'pie', viewVersion: 1, viewConfig: {}, title: 'Pie Chart', hidden: false,
      layouts: { desktop: { x: 0, y: 0, w: 6, h: 4 }, tablet: { x: 0, y: 0, w: 6, h: 4 }, mobile: { x: 0, y: 0, w: 1, h: 4 } },
    },
  };
  beforeEach(() => {
    api.catalog.mockResolvedValue({ data: [entry] } as any);
    api.data.mockImplementation(async (_project, widgets) => ({ data: Object.fromEntries(widgets.map(w => [w.id, {
      status: 'ready', fetchedAt: new Date().toISOString(), data: { kind: 'category_series', categories: (w.metricConfig.segments as any[]).map(s => ({ key: s.id, label: s.label, value: 10 })) },
    }])) }) as any);
  });

  it('configures in edit mode before inserting, cancels without changing the draft, and inserts as one undoable operation', async () => {
    render(<DashboardHarness projectId={1} />);
    await editDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Pie Chart' }));
    expect(api.data).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('No changes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Pie Chart' }));
    fireEvent.change(screen.getByLabelText('Widget title'), { target: { value: 'My distribution' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Configure My distribution' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('button', { name: 'Configure My distribution' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(screen.getByRole('button', { name: 'Configure My distribution' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Configure My distribution' })).toBeNull();
    expect(api.save).not.toHaveBeenCalled();
  });

  it('stages valid settings, cancels invalid edits, saves/reloads stable IDs and preserves layout, visibility and removal', async () => {
    let saved: any = definition(2);
    api.list.mockImplementation(async () => ({ data: { dashboards: [saved], selectedDashboardId: 2 } }) as any);
    api.save.mockImplementation(async (_p, _id, body) => {
      saved = { ...saved, ...structuredClone(body), revision: saved.revision + 1 };
      return { data: saved } as any;
    });
    const page = render(<DashboardHarness projectId={1} />);
    await editDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Pie Chart' }));
    fireEvent.change(screen.getByLabelText('Segment 1 name'), { target: { value: 'Smoke cases' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add widget' }));
    await waitFor(() => expect(api.data).toHaveBeenCalled());
    const inserted = (api.data.mock.calls.at(-1)![1][0].metricConfig.segments as any[])[0];
    fireEvent.click(screen.getByRole('button', { name: 'Configure Pie Chart' }));
    fireEvent.change(screen.getByLabelText('Segment 1 name'), { target: { value: '' } });
    expect((screen.getByRole('button', { name: 'Apply changes' }) as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector('[data-widget-id]')?.textContent).toContain('Smoke cases');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Configure Pie Chart' }));
    expect((screen.getByLabelText('Segment 1 name') as HTMLInputElement).value).toBe('Smoke cases');
    fireEvent.change(screen.getByLabelText('Segment 1 name'), { target: { value: 'Critical cases' } });
    fireEvent.change(screen.getByLabelText('Column'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Pie Chart' }).textContent).toContain('Critical cases'));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Pie Chart' }).textContent).toContain('Smoke cases'));
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
    expect(saved.widgets[0].metricConfig.segments[0]).toEqual({ ...inserted, label: 'Critical cases' });
    expect(saved.widgets[0].layouts.desktop.x).toBe(2);
    const id = saved.widgets[0].id;
    page.unmount();
    render(<DashboardHarness projectId={1} />);
    await screen.findByText('Critical cases');
    await editDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Configure Pie Chart' }));
    expect((screen.getByLabelText('Segment 1 name') as HTMLInputElement).value).toBe('Critical cases');
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saved.widgets[0].hidden).toBe(true));
    expect(saved.widgets[0].id).toBe(id);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
    await editDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Configure Pie Chart' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove widget' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saved.widgets).toEqual([]));
  });
});
