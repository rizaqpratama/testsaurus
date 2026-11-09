import JSZip = require('jszip');
import { randomUUID } from 'crypto';
import { ProjectBackupsService } from '../src/test-management/backup/project-backups.service';
import { DashboardAccessPolicy } from '../src/test-execution/dashboards/dashboard-access.policy';
import { TestCaseFilterPieMetric } from '../src/test-execution/dashboards/metrics/test-case-filter-pie.metric';
import { WidgetRegistry } from '../src/test-execution/dashboards/widget.registry';
describe('Dashboard project backup section', () => {
  it('exports only the shared default and loads both new and old bundles', async () => {
    const service = Object.create(ProjectBackupsService.prototype) as any;
    const project = { id: 1, name: 'Project', slug: 'project' };
    const registry = new WidgetRegistry(new DashboardAccessPolicy({} as any));
    new TestCaseFilterPieMetric(registry, {} as any, {} as any, {} as any).onModuleInit();
    const widgets = [{
      ...registry.catalog({ userId: 1, allScopes: true, scopes: new Set() })[0].defaultWidget,
      id: randomUUID(),
      metricConfig: { segments: [{ id: 'smoke', label: 'Smoke tests', filter: { tags: ['Smoke'] } }] },
    }];
    const findDefault = vi.fn().mockResolvedValue({
      id: 5,
      kind: 'project_default',
      ownerUserId: null,
      name: 'Shared',
      schemaVersion: 1,
      widgets,
    });
    Object.assign(service, {
      logger: { log: vi.fn() },
      catalog: { project: vi.fn().mockResolvedValue(project), exportCatalog: vi.fn().mockResolvedValue({ folders: [], tags: [], testCases: [] }) },
      transactions: { current: () => ({}), within: (_scope: unknown, work: () => Promise<any>) => work() },
      identity: { exportMembers: vi.fn().mockResolvedValue([]), usersByIds: vi.fn().mockResolvedValue([]) },
      auditLedger: { exportProject: vi.fn().mockResolvedValue([]) },
      participants: {
        executionParticipant: { exportProject: async () => {
          const row = await findDefault({ where: { projectId: 1, kind: 'project_default' } });
          return { testRuns: [], reportingTestRunIds: [], dashboard: row ? { name: row.name, schemaVersion: row.schemaVersion, widgets: row.widgets } : null };
        }, attachFiles: async () => new Map() },
        intelligenceParticipant: { exportProject: async () => ({ profiles: [], knowledgeDocuments: [], sessions: [], feedback: [] }), attachFiles: async () => new Map() },
      },
    });
    const { buffer } = await service.buildZip(1);
    expect(findDefault).toHaveBeenCalledWith({
      where: { projectId: 1, kind: 'project_default' },
    });
    const zip = await JSZip.loadAsync(buffer);
    const section = JSON.parse(
      await zip.file('data/project-dashboard.json')!.async('string'),
    );
    expect(section).toEqual({ name: 'Shared', schemaVersion: 1, widgets });
    expect(JSON.stringify(section)).not.toContain('ownerUserId');
    expect(
      Object.keys(zip.files).some(
        (k) => k.includes('preference') || k.includes('personal-dashboard'),
      ),
    ).toBe(false);
    expect((await service.loadBundle(buffer)).projectDashboard).toEqual(
      section,
    );
    zip.remove('data/project-dashboard.json');
    expect(
      (
        await service.loadBundle(
          await zip.generateAsync({ type: 'nodebuffer' }),
        )
      ).projectDashboard,
    ).toBeNull();
  });
});
