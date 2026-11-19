import { describe, expect, it, vi } from 'vitest';
import { ProjectBackupExecutor } from './project-backup.executor';

describe('ProjectBackupExecutor', () => {
  const context = { executionId: 'run-1', scheduleId: 's-1' } as never;

  it('creates a scheduled backup for the payload project', async () => {
    const creation = { create: vi.fn().mockResolvedValue({}) };
    const executor = new ProjectBackupExecutor(creation as never);
    expect(executor.type).toBe('project-backup');
    await executor.execute({ projectId: 12 }, context);
    expect(creation.create).toHaveBeenCalledWith(12, 'scheduled');
  });

  it.each([{}, { projectId: '12' }, { projectId: 0 }])('rejects payload %j without creating a backup', async (payload) => {
    const creation = { create: vi.fn() };
    await expect(new ProjectBackupExecutor(creation as never).execute(payload, context)).rejects.toThrow('numeric projectId');
    expect(creation.create).not.toHaveBeenCalled();
  });
});
