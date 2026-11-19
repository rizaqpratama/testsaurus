import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ValidateProjectBackupRestoreUseCase } from './validate-project-backup-restore.use-case';

describe('ValidateProjectBackupRestoreUseCase', () => {
  const build = (project: unknown) => {
    const bundle = { marker: 'bundle' };
    const catalog = { project: vi.fn().mockResolvedValue(project) };
    const archive = { loadBundle: vi.fn().mockResolvedValue(bundle) };
    const validation = { validate: vi.fn().mockResolvedValue({ canRestore: true }) };
    const useCase = new ValidateProjectBackupRestoreUseCase(catalog as never, { current: () => undefined } as never, archive as never, validation as never);
    return { archive, bundle, useCase, validation };
  };

  it('validates the loaded archive against the target project without writing', async () => {
    const { archive, bundle, useCase, validation } = build({ id: 3 });
    await expect(useCase.execute({ projectId: 3, archive: Buffer.from('zip') })).resolves.toEqual({ canRestore: true });
    expect(archive.loadBundle).toHaveBeenCalledWith(Buffer.from('zip'));
    expect(validation.validate).toHaveBeenCalledWith(3, bundle);
  });

  it('reports a missing project before reading the archive', async () => {
    const { archive, useCase } = build(null);
    await expect(useCase.execute({ projectId: 3, archive: Buffer.from('zip') })).rejects.toThrow(NotFoundException);
    expect(archive.loadBundle).not.toHaveBeenCalled();
  });
});
