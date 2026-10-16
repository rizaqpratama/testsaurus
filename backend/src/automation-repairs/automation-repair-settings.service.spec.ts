import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationRepairSettingsService, validRepairBranch } from './automation-repair-settings.service';
import { AutomationRepairSettingsEntity } from './automation-repair-settings.entity';

describe('AutomationRepairSettingsService', () => {
  let stored: AutomationRepairSettingsEntity | null;
  let service: AutomationRepairSettingsService;
  let workflows: Array<{ githubRepoName: string | null }>;
  let executionRepos: Array<{ owner: string | null; name: string | null }>;
  let servesProject: ReturnType<typeof vi.fn>;
  let isConfigured: ReturnType<typeof vi.fn>;
  const behavior = { baseBranch: 'master', sourceMode: 'latest_branch' as const };
  beforeEach(() => {
    stored = null;
    servesProject = vi.fn().mockReturnValue(true);
    workflows = [{ githubRepoName: 'qa-cs---py' }, { githubRepoName: 'qa-billing' }, { githubRepoName: null }];
    executionRepos = [{ owner: 'legacy-org', name: 'qa-old' }, { owner: null, name: null }];
    const query = { addSelect: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), getOne: vi.fn(async () => stored ? { ...stored } : null) };
    const repo = { createQueryBuilder: vi.fn(() => query), create: vi.fn((v) => ({ ...v })), save: vi.fn(async (v) => { stored = { ...v }; return v; }) };
    isConfigured = vi.fn().mockReturnValue(true);
    const executionQuery = { innerJoin: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(), distinct: vi.fn().mockReturnThis(), getRawMany: vi.fn(async () => executionRepos) };
    service = new AutomationRepairSettingsService(repo as never, { find: vi.fn().mockResolvedValue([{ lastSeenAt: new Date(), allowedRepositories: null }]) } as never,
      { findOneBy: vi.fn().mockResolvedValue({ id: 1, githubRepoOwner: 'ninja-van' }) } as never, { isConfigured } as never,
      { find: vi.fn(async () => workflows) } as never, { createQueryBuilder: vi.fn(() => executionQuery) } as never, { servesProject } as never);
  });
  it('reports the explicit automatic trigger switch without a timing scheduler', async () => {
    vi.stubEnv('AUTOMATION_REPAIR_AUTO_QUEUE_ENABLED','false');
    expect(await service.get(1)).toMatchObject({ autoQueueEnabled: false });
    vi.stubEnv('AUTOMATION_REPAIR_AUTO_QUEUE_ENABLED','true');
    expect(await service.get(1)).toMatchObject({ autoQueueEnabled: true });
    vi.unstubAllEnvs();
  });
  it('returns platform publishing readiness without project credential fields', async () => {
    const result = await service.update(1, behavior);
    expect(result).toMatchObject({ publishingConfigured: true, workerOnline: true });
    expect(result).not.toHaveProperty('publisherToken');
    expect(result).not.toHaveProperty('publisherTokenConfigured');
    expect(result).not.toHaveProperty('autoPublishDraft');
    expect(result).not.toHaveProperty('encryptionReady');
    expect(stored).not.toHaveProperty('publisherToken');
  });
  it('reports missing platform publishing setup without blocking investigation settings', async () => {
    isConfigured.mockReturnValue(false);
    expect(await service.update(1, behavior)).toMatchObject({ publishingConfigured: false });
  });
  it('does not advertise a worker assigned to a different project', async () => {
    servesProject.mockReturnValue(false);
    expect(await service.get(2)).toMatchObject({ workerOnline: false, workerLastSeenAt: null });
  });
  it('lists workflow and execution repositories without inventing names from missing metadata', async () => {
    const result = await service.get(1);
    expect(result.repositories).toEqual(['legacy-org/qa-old', 'ninja-van/qa-billing', 'ninja-van/qa-cs---py']);
    expect(result.baseBranch).toBe('');
  });
  it('allows an empty override to inherit each workflow branch', async () => {
    expect((await service.update(1, { ...behavior, baseBranch: '' })).baseBranch).toBe('');
  });
  it.each(['../master', 'master..bad', '-master', 'master//bad', 'master.lock', 'foo/.hidden', 'master;echo'])('rejects unsafe branch %s', (branch) => {
    expect(validRepairBranch(branch)).toBe(false);
  });
});
