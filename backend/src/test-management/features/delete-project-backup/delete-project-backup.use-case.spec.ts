import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DeleteProjectBackupUseCase } from './delete-project-backup.use-case';

describe('DeleteProjectBackupUseCase', () => {
  const build = (backup: unknown, deleteObject = vi.fn().mockResolvedValue(undefined)) => {
    const repo = { findOne: vi.fn().mockResolvedValue(backup), remove: vi.fn().mockResolvedValue(undefined) };
    return { deleteObject, repo, useCase: new DeleteProjectBackupUseCase(repo as never, { delete: deleteObject } as never) };
  };

  it('deletes the stored object and the record, scoped to the project', async () => {
    const backup = { id: 8, storageKey: 'project-backups/2/a.zip' };
    const { deleteObject, repo, useCase } = build(backup);
    await expect(useCase.execute({ projectId: 2, backupId: 8 })).resolves.toEqual({ deleted: true });
    expect(repo.findOne).toHaveBeenCalledWith({ where: { id: 8, projectId: 2 } });
    expect(deleteObject).toHaveBeenCalledWith('project-backups/2/a.zip');
    expect(repo.remove).toHaveBeenCalledWith(backup);
  });

  it('still removes the record when object cleanup fails', async () => {
    const { repo, useCase } = build({ id: 8, storageKey: 'k' }, vi.fn().mockRejectedValue(new Error('storage down')));
    await expect(useCase.execute({ projectId: 2, backupId: 8 })).resolves.toEqual({ deleted: true });
    expect(repo.remove).toHaveBeenCalledTimes(1);
  });

  it('skips storage for a record without an object', async () => {
    const { deleteObject, repo, useCase } = build({ id: 8, storageKey: null });
    await useCase.execute({ projectId: 2, backupId: 8 });
    expect(deleteObject).not.toHaveBeenCalled();
    expect(repo.remove).toHaveBeenCalledTimes(1);
  });

  it('rejects a backup that does not belong to the project', async () => {
    const { repo, useCase } = build(null);
    await expect(useCase.execute({ projectId: 2, backupId: 8 })).rejects.toThrow(NotFoundException);
    expect(repo.remove).not.toHaveBeenCalled();
  });
});
