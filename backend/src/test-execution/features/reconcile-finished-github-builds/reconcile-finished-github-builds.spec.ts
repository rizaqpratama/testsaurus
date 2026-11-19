import { describe, expect, it, vi } from 'vitest';
import { ReconcileFinishedGithubBuildsExecutor } from './reconcile-finished-github-builds.executor';

const context = { scheduleId: 9, executionId: 33 } as never;

function setup(batches: Array<Array<{ id: number }>>, schedule: Array<{ id: number }> = [{ id: 9 }]) {
  const query = vi.fn().mockResolvedValueOnce(schedule);
  for (const batch of batches) query.mockResolvedValueOnce(batch);
  query.mockResolvedValue([]);
  const reconcile = vi.fn();
  const executor = new ReconcileFinishedGithubBuildsExecutor({ query } as never, { reconcileFinishedGithubRun: reconcile } as never);
  return { executor, query, reconcile };
}

describe('ReconcileFinishedGithubBuildsExecutor', () => {
  it('walks batches by id cursor and counts reconciled and skipped executions', async () => {
    const { executor, query, reconcile } = setup([[{ id: 1 }, { id: 2 }], [{ id: 3 }]]);
    reconcile.mockResolvedValueOnce('failed').mockResolvedValueOnce(null).mockResolvedValueOnce('cancelled');

    const result = await executor.execute({ graceMinutes: 10 }, context);

    expect(result).toEqual({ scanned: 3, reconciled: 2, skipped: 1, graceMinutes: 10 });
    expect(reconcile).toHaveBeenCalledWith(1, 10);
    expect(reconcile).toHaveBeenCalledWith(3, 10);
    expect(query.mock.calls[2][1][2]).toBe(2);
  });

  it('keeps going when one execution throws', async () => {
    const { executor, reconcile } = setup([[{ id: 1 }, { id: 2 }]]);
    reconcile.mockRejectedValueOnce(new Error('bad token')).mockResolvedValueOnce('failed');

    const result = await executor.execute(null, context);

    expect(result).toEqual({ scanned: 2, reconciled: 1, skipped: 1, graceMinutes: 5 });
  });

  it('refuses a schedule that is not global', async () => {
    const { executor, reconcile } = setup([], []);

    await expect(executor.execute({}, context)).rejects.toThrow(/global schedule/);
    expect(reconcile).not.toHaveBeenCalled();
  });
});
