import { ProjectBackupsService } from './project-backups.service';

describe('project restore report cleanup', () => {
  it('queues report object deletion for every run within the restore transaction before removing runs', async () => {
    const order: string[] = [];
    const manager = {
      query: vi.fn(async (sql: string) => {
        if (sql.startsWith('SELECT id FROM test_runs')) return [{ id: 7 }, { id: 11 }];
        if (sql.startsWith('DELETE FROM test_runs')) order.push('delete runs');
        return [];
      }),
    };
    const reports = {
      deleteRunReports: vi.fn(async (runId: number, transaction: unknown) => {
        expect(transaction).toBe(manager);
        order.push(`queue ${runId}`);
      }),
    };
    const service = Object.assign(Object.create(ProjectBackupsService.prototype), { reports });
    await service.deleteProjectData(manager, 3);
    expect(order).toEqual(['queue 7', 'queue 11', 'delete runs']);
    expect(manager.query).toHaveBeenCalledWith(
      'SELECT id FROM test_runs WHERE "projectId" = $1 ORDER BY id FOR UPDATE', [3],
    );
  });
});
