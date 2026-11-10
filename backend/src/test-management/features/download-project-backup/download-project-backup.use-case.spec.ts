import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DownloadProjectBackupUseCase } from './download-project-backup.use-case';

describe('DownloadProjectBackupUseCase', () => {
  const build = (backup: unknown) => {
    const stream = { pipe: vi.fn() };
    const storage = { getObjectStream: vi.fn().mockResolvedValue({ body: stream, contentLength: 42 }) };
    const repo = { findOne: vi.fn().mockResolvedValue(backup) };
    return { repo, storage, stream, useCase: new DownloadProjectBackupUseCase(repo as never, storage as never) };
  };

  it('streams a completed backup from storage', async () => {
    const backup = { id: 5, status: 'completed', storageKey: 'k', filename: 'p.zip' };
    const { repo, storage, stream, useCase } = build(backup);
    await expect(useCase.execute({ projectId: 1, backupId: 5 })).resolves.toEqual({ backup, stream, contentLength: 42 });
    expect(repo.findOne).toHaveBeenCalledWith({ where: { id: 5, projectId: 1 } });
    expect(storage.getObjectStream).toHaveBeenCalledWith('k');
  });

  it.each([null, { id: 5, status: 'pending', storageKey: null }, { id: 5, status: 'failed', storageKey: 'k' }, { id: 5, status: 'completed', storageKey: null }])(
    'does not serve %j', async (backup) => {
      const { storage, useCase } = build(backup);
      await expect(useCase.execute({ projectId: 1, backupId: 5 })).rejects.toThrow(NotFoundException);
      expect(storage.getObjectStream).not.toHaveBeenCalled();
    });
});
