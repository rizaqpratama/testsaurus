import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectBackupCreation } from './project-backup-creation';

function fixture(options: { buildFails?: boolean; existing?: Array<{ id: number; storageKey: string | null; completedAt: Date }> } = {}) {
  const saves: Array<Record<string, unknown>> = [];
  const repo = {
    create: vi.fn((value) => ({ id: 31, ...value })),
    save: vi.fn(async (value) => { saves.push({ ...value }); return value; }),
    find: vi.fn(async () => options.existing ?? []),
    remove: vi.fn(async () => undefined),
  };
  const storage = { upload: vi.fn(async () => undefined), delete: vi.fn(async () => undefined) };
  const archive = { buildZip: vi.fn(async () => {
    if (options.buildFails) throw new Error('snapshot failed');
    return { buffer: Buffer.from('zip'), checksum: 'a'.repeat(64) };
  }) };
  const catalog = { project: vi.fn(async () => ({ slug: 'alpha' })) };
  const creation = new ProjectBackupCreation(repo as never, catalog as never, { current: () => undefined } as never, storage as never, archive as never);
  return { archive, creation, repo, saves, storage };
}

describe('ProjectBackupCreation', () => {
  afterEach(() => { delete process.env.BACKUP_RETENTION_COUNT; delete process.env.BACKUP_RETENTION_DAYS; });

  it('saves a pending record, uploads the archive and completes the record', async () => {
    const { creation, saves, storage } = fixture();
    const record = await creation.create(7, 'manual');
    expect(saves.map((save) => save.status)).toEqual(['pending', 'completed']);
    expect(saves[0]).toMatchObject({ projectId: 7, trigger: 'manual', storageKey: null, sizeBytes: null });
    expect(String(saves[0].filename)).toMatch(/^alpha-backup-.*\.zip$/);
    expect(storage.upload).toHaveBeenCalledWith(Buffer.from('zip'), expect.stringMatching(/^project-backups\/7\/.+\.zip$/), 'application/zip');
    expect(record).toMatchObject({ status: 'completed', sizeBytes: 3, checksumSha256: 'a'.repeat(64), errorSummary: null });
  });

  it('records a failed attempt with its message and rethrows', async () => {
    const { creation, saves, storage } = fixture({ buildFails: true });
    await expect(creation.create(7, 'manual')).rejects.toThrow('snapshot failed');
    expect(saves.map((save) => save.status)).toEqual(['pending', 'failed']);
    expect(saves[1]).toMatchObject({ errorSummary: 'snapshot failed' });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('prunes scheduled backups beyond the retention count, but never after a manual backup', async () => {
    process.env.BACKUP_RETENTION_COUNT = '1';
    const fresh = new Date();
    const rows = [{ id: 1, storageKey: 'new', completedAt: fresh }, { id: 2, storageKey: 'old', completedAt: fresh }, { id: 3, storageKey: null, completedAt: fresh }];
    const scheduled = fixture({ existing: rows });
    await scheduled.creation.create(7, 'scheduled');
    expect(scheduled.repo.find).toHaveBeenCalledWith({ where: { projectId: 7, trigger: 'scheduled', status: 'completed' }, order: { completedAt: 'DESC' } });
    expect(scheduled.storage.delete).toHaveBeenCalledTimes(1);
    expect(scheduled.storage.delete).toHaveBeenCalledWith('old');
    expect(scheduled.repo.remove).toHaveBeenCalledTimes(2);

    const manual = fixture({ existing: rows });
    await manual.creation.create(7, 'manual');
    expect(manual.repo.find).not.toHaveBeenCalled();
  });
});
