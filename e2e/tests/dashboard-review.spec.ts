import { randomUUID } from 'node:crypto';
import { test, expect, data } from '../src/catalog-fixture';

type Widget = { id: string; metricKey: string; metricVersion: number; metricConfig: Record<string, unknown>; viewKey: string; viewVersion: number; viewConfig: Record<string, unknown>; title: string; hidden: boolean; layouts: Record<string, { x: number; y: number; w: number; h: number }> };
type Dashboard = { id: number; name: string; revision: number; widgets: Widget[]; capabilities: { canEdit: boolean } };

test('J17: saved dashboard filters show seeded catalog metrics and retain revisioned layout', async ({ request, catalog, member }) => {
  const { apiURL } = member;
  await data(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers,
    data: { title: `Dashboard unrelated ${randomUUID()}`, content: 'Scenario: unrelated' },
  }));
  const base = `${apiURL}/projects/${catalog.project.id}`;
  const created = await data<Dashboard>(await request.post(`${base}/dashboards`, {
    headers: member.headers, data: { name: `E2E review ${randomUUID().slice(0, 8)}` },
  }));
  const catalogEntries = await data<Array<{ metricKey: string; defaultWidget: Omit<Widget, 'id'> }>>(await request.get(`${base}/dashboard/widget-catalog`, { headers: member.headers }));
  const pie = catalogEntries.find(entry => entry.metricKey === 'test_case_filter_pie');
  expect(pie).toBeDefined();
  const widget: Widget = {
    ...pie!.defaultWidget,
    id: randomUUID(),
    title: 'Known catalog review',
    metricConfig: { segments: [
      { id: 'all', label: 'All cases', filter: {} },
      { id: 'target', label: 'Target case', filter: { q: catalog.testCase.title } },
    ] },
    layouts: {
      desktop: { x: 2, y: 1, w: 6, h: 4 },
      tablet: { x: 0, y: 2, w: 6, h: 4 },
      mobile: { x: 0, y: 3, w: 1, h: 4 },
    },
  };

  await test.step('Editor saves filtered widgets and the layout survives a fresh dashboard read', async () => {
    const saved = await data<Dashboard>(await request.put(`${base}/dashboards/${created.id}`, {
      headers: member.headers, data: { expectedRevision: created.revision, name: created.name, widgets: [widget] },
    }));
    expect(saved).toMatchObject({ revision: created.revision + 1, widgets: [widget] });
    expect(await data<Dashboard>(await request.get(`${base}/dashboards/${created.id}`, { headers: member.headers }))).toMatchObject({ revision: saved.revision, widgets: [widget] });
    const selected = await request.put(`${base}/dashboard-preference`, { headers: member.headers, data: { dashboardId: created.id } });
    expect(selected.ok()).toBeTruthy();
    expect(await data<{ selectedDashboardId: number }>(await request.get(`${base}/dashboards`, { headers: member.headers }))).toMatchObject({ selectedDashboardId: created.id });
  });

  await test.step('Metric result matches the fixture catalog and configured filter', async () => {
    const result = await data<Record<string, { status: string; data: { kind: string; categories: Array<{ key: string; value: number }> } }>>(await request.post(`${base}/dashboard/widgets/data`, {
      headers: member.headers, data: { widgets: [widget] },
    }));
    expect(result[widget.id]).toMatchObject({ status: 'ready', data: { kind: 'category_series', categories: [{ key: 'all', value: 2 }, { key: 'target', value: 1 }] } });
  });

  await test.step('Stale editor revision is rejected without overwriting the saved layout', async () => {
    const conflict = await request.put(`${base}/dashboards/${created.id}`, {
      headers: member.headers, data: { expectedRevision: created.revision, name: 'stale overwrite', widgets: [] },
    });
    expect(conflict.status()).toBe(409);
    expect(await data<Dashboard>(await request.get(`${base}/dashboards/${created.id}`, { headers: member.headers }))).toMatchObject({ revision: created.revision + 1, name: created.name, widgets: [widget] });
  });
});
