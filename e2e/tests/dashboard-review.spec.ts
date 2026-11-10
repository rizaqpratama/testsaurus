import { randomUUID } from 'node:crypto';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Widget = { id: string; metricKey: string; metricVersion: number; metricConfig: Record<string, unknown>; viewKey: string; viewVersion: number; viewConfig: Record<string, unknown>; title: string; hidden: boolean; layouts: Record<string, { x: number; y: number; w: number; h: number }> };
type Dashboard = { id: number; name: string; revision: number; widgets: Widget[]; capabilities: { canEdit: boolean } };

test('J17: stale API editor revision cannot overwrite a saved dashboard', async ({ request, catalog, member }) => {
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

  await data(await request.put(`${base}/dashboards/${created.id}`, { headers: member.headers, data: { expectedRevision: created.revision, name: created.name, widgets: [widget] } }));

  await test.step('Stale editor revision is rejected without overwriting the saved layout', async () => {
    const conflict = await request.put(`${base}/dashboards/${created.id}`, {
      headers: member.headers, data: { expectedRevision: created.revision, name: 'stale overwrite', widgets: [] },
    });
    expect(conflict.status()).toBe(409);
    expect(await data<Dashboard>(await request.get(`${base}/dashboards/${created.id}`, { headers: member.headers }))).toMatchObject({ revision: created.revision + 1, name: created.name, widgets: [widget] });
  });
});

test('J17: configure filtered dashboard widget and layout through UI, save and reload rendered metrics', async ({ page, request, baseURL, catalog, member }) => {
  const { apiURL, headers } = member;
  await data(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, { headers, data: { title: 'Unrelated dashboard control', content: 'Scenario: unrelated dashboard control' } }));
  const base = `${apiURL}/projects/${catalog.project.id}`;
  const prepared = await data<Dashboard>(await request.post(`${base}/dashboards`, { headers, data: { name: 'QA dashboard fixture' } }));
  await data(await request.put(`${base}/dashboards/${prepared.id}`, { headers, data: { expectedRevision: prepared.revision, name: prepared.name, widgets: [] } }));
  await data(await request.put(`${base}/dashboard-preference`, { headers, data: { dashboardId: prepared.id } }));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/dashboard`);
  const editing = page.getByRole('region', { name: 'Dashboard editing', exact: true });
  await test.step('Build a pie widget with independently counted all-cases and title-filtered segments in UI', async () => {
    await page.getByRole('button', { name: 'Edit dashboard', exact: true }).click();
    await editing.getByLabel('Dashboard name', { exact: true }).fill('QA dashboard reviewed');
    await editing.getByRole('button', { name: 'Add widget', exact: true }).click();
    await page.getByRole('dialog', { name: 'Add widget', exact: true }).getByRole('button', { name: 'Add Pie Chart', exact: true }).click();
    const config = page.getByRole('dialog', { name: 'Configure Pie Chart', exact: true });
    await config.getByLabel('Widget title', { exact: true }).fill('Known catalog review');
    await config.getByLabel('Segment 1 name', { exact: true }).fill('All cases');
    await config.getByRole('button', { name: 'Add segment', exact: true }).click();
    await config.getByLabel('Segment 2 name', { exact: true }).fill('Target case');
    const segment = config.getByRole('region', { name: 'Segment 2', exact: true });
    await segment.getByRole('textbox', { name: 'Search test cases', exact: true }).fill(catalog.testCase.title);
    await config.getByRole('button', { name: 'Add widget', exact: true }).click();
  });
  let saved: Dashboard;
  await test.step('Configure geometry and save the dashboard through UI', async () => {
    await page.getByRole('button', { name: 'Configure Known catalog review', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Widget settings', exact: true });
    await settings.getByLabel('Width (blocks)', { exact: true }).fill('6');
    await settings.getByLabel('Height (blocks)', { exact: true }).fill('5');
    await settings.getByLabel('Column', { exact: true }).fill('2');
    await settings.getByLabel('Row', { exact: true }).fill('2');
    await settings.getByRole('button', { name: 'Apply changes', exact: true }).click();
    const persisted = page.waitForResponse(response => response.url().endsWith(`/dashboards/${prepared.id}`) && response.request().method() === 'PUT');
    await editing.getByRole('button', { name: 'Save', exact: true }).click();
    saved = await data<Dashboard>(await persisted);
    await expect(editing).not.toBeVisible();
    await page.reload();
    const widget = page.getByRole('region', { name: 'Known catalog review', exact: true });
    const counts = widget.getByRole('list', { name: 'Segment counts and percentages', exact: true });
    await expect(counts.getByRole('listitem').filter({ hasText: 'All cases' }).getByText('2', { exact: true })).toBeVisible();
    await expect(counts.getByRole('listitem').filter({ hasText: 'Target case' }).getByText('1', { exact: true })).toBeVisible();
    expect(saved.widgets[0]).toMatchObject({ title: 'Known catalog review', layouts: { desktop: { x: 1, y: 1, w: 6, h: 5 } } });
  });
  await test.step('Reopen the editor after reload and verify saved layout and filters remain editable', async () => {
    await page.getByRole('button', { name: 'Edit dashboard', exact: true }).click();
    await expect(editing.getByLabel('Dashboard name', { exact: true })).toHaveValue('QA dashboard reviewed');
    await page.getByRole('button', { name: 'Configure Known catalog review', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Widget settings', exact: true });
    await expect(settings.getByLabel('Column', { exact: true })).toHaveValue('2');
    await expect(settings.getByLabel('Width (blocks)', { exact: true })).toHaveValue('6');
    await settings.getByRole('button', { name: 'Filters for segment 2', exact: true }).click();
    await expect(settings.getByRole('region', { name: 'Segment 2', exact: true }).getByRole('textbox', { name: 'Search test cases', exact: true })).toHaveValue(catalog.testCase.title);
    await settings.getByRole('button', { name: 'Cancel', exact: true }).click();
    await editing.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(await data<Dashboard>(await request.get(`${base}/dashboards/${prepared.id}`, { headers }))).toMatchObject({ revision: saved.revision, name: saved.name, widgets: saved.widgets });
  });
});
