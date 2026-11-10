import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { RestoreProjectBackupUseCase } from './restore-project-backup.use-case';

function fixture(canRestore = true) {
  const calls: string[] = [];
  const project = { name: 'Project', githubRepoOwner: null };
  const bundle = { marker: 'bundle' };
  const validation = { canRestore, warnings: [] };
  const catalog = { project: vi.fn(async () => { calls.push('project'); return project; }) };
  const archive = { loadBundle: vi.fn(async () => { calls.push('load'); return bundle; }) };
  const validator = { validate: vi.fn(async () => { calls.push('validate'); return validation; }) };
  const coordinator = { restore: vi.fn(async () => { calls.push('restore'); return { projectId: 4 }; }) };
  const useCase = new RestoreProjectBackupUseCase(catalog as never, { current: () => undefined } as never, archive as never, validator as never, coordinator as never);
  return { calls, catalog, coordinator, project, bundle, validation, useCase };
}

describe('RestoreProjectBackupUseCase', () => {
  it('resolves the project, loads and validates the archive, then restores with the actor', async () => {
    const { calls, coordinator, project, bundle, validation, useCase } = fixture();
    await expect(useCase.execute({ projectId: 4, archive: Buffer.from('zip'), actorUserId: 9 })).resolves.toEqual({ projectId: 4 });
    expect(calls).toEqual(['project', 'load', 'validate', 'restore']);
    expect(coordinator.restore).toHaveBeenCalledWith({ projectId: 4, project, bundle, validation, actorUserId: 9 });
  });

  it('defaults the actor to null', async () => {
    const { coordinator, useCase } = fixture();
    await useCase.execute({ projectId: 4, archive: Buffer.from('zip') });
    expect(coordinator.restore).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: null }));
  });

  it('refuses an archive whose validation issues are unresolved before any write', async () => {
    const { calls, coordinator, useCase } = fixture(false);
    await expect(useCase.execute({ projectId: 4, archive: Buffer.from('zip') })).rejects.toThrow(BadRequestException);
    expect(coordinator.restore).not.toHaveBeenCalled();
    expect(calls).toEqual(['project', 'load', 'validate']);
  });

  it('reports a missing project before reading the archive', async () => {
    const { calls, catalog, useCase } = fixture();
    catalog.project.mockResolvedValueOnce(null as never);
    await expect(useCase.execute({ projectId: 4, archive: Buffer.from('zip') })).rejects.toThrow(NotFoundException);
    expect(calls).toEqual([]);
  });
});
