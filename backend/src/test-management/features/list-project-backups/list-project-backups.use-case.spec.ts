import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ListProjectBackupsUseCase } from './list-project-backups.use-case';

describe('ListProjectBackupsUseCase', () => {
  const build = (project: unknown) => {
    const rows = [{ id: 2 }, { id: 1 }];
    const repo = { find: vi.fn().mockResolvedValue(rows) };
    const catalog = { project: vi.fn().mockResolvedValue(project) };
    return { catalog, repo, rows, useCase: new ListProjectBackupsUseCase(repo as never, catalog as never, { current: () => undefined } as never) };
  };

  it("lists the project's backups newest first", async () => {
    const { repo, rows, useCase } = build({ id: 6 });
    await expect(useCase.execute({ projectId: 6 })).resolves.toBe(rows);
    expect(repo.find).toHaveBeenCalledWith({ where: { projectId: 6 }, order: { createdAt: 'DESC' } });
  });

  it('reports a missing project instead of an empty list', async () => {
    const { repo, useCase } = build(null);
    await expect(useCase.execute({ projectId: 6 })).rejects.toThrow(NotFoundException);
    expect(repo.find).not.toHaveBeenCalled();
  });
});
