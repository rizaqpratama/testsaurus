import { restoreDashboardBackup } from './dashboard-backup';
describe('Dashboard backup restoration', () => {
  const maps = {
    folders: new Map([[1, 11]]),
    tags: new Map([[2, 22]]),
    runs: new Map([[3, 33]]),
  };
  it('uses the empty starter for older backups', () => {
    expect(restoreDashboardBackup(null, maps, []).widgets).toEqual([]);
  });
  it('creates independent widget IDs, remaps refs, flags missing refs and preserves unknown versions', () => {
    const warnings: string[] = [];
    const input = {
      name: 'Shared',
      schemaVersion: 2,
      widgets: [
        {
          id: 'old',
          metricKey: 'retired',
          metricConfig: { folderId: 1, tagIds: [2, 9], testRunIds: [3] },
        } as any,
      ],
    };
    const output = restoreDashboardBackup(input, maps, warnings);
    expect(output.schemaVersion).toBe(2);
    expect(output.widgets[0].id).not.toBe('old');
    expect(output.widgets[0].metricConfig).toEqual({
      folderId: 11,
      tagIds: [22, null],
      testRunIds: [33],
    });
    expect(warnings.join(' ')).toContain('unavailable');
    expect(warnings.join(' ')).toContain('unsupported');
    expect(input.widgets[0].metricConfig.folderId).toBe(1);
  });
});
