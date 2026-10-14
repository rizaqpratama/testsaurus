import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
import { AutomationRepairSettingsService, validRepairBranch } from './automation-repair-settings.service';
import { AutomationRepairSettingsEntity } from './automation-repair-settings.entity';

describe('AutomationRepairSettingsService', () => {
  let stored: AutomationRepairSettingsEntity | null;
  let service: AutomationRepairSettingsService;
  let workflows: Array<{ githubRepoName: string | null }>;
  let executionRepos: Array<{ owner: string | null; name: string | null }>;
  let servesProject: ReturnType<typeof vi.fn>;
  let verify: ReturnType<typeof vi.fn>;
  const behavior = { enabled: true, baseBranch: 'master', sourceMode: 'latest_branch' as const, autoPublishDraft: false };
  beforeEach(() => {
    stored = null;
    servesProject = vi.fn().mockReturnValue(true);
    workflows = [{ githubRepoName: 'qa-cs---py' }, { githubRepoName: 'qa-billing' }, { githubRepoName: null }];
    executionRepos = [{ owner: 'legacy-org', name: 'qa-old' }, { owner: null, name: null }];
    const query = { addSelect: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), getOne: vi.fn(async () => stored ? { ...stored } : null) };
    const repo = { createQueryBuilder: vi.fn(() => query), create: vi.fn((v) => ({ ...v })), save: vi.fn(async (v) => { stored = { ...v }; return v; }) };
    verify = vi.fn().mockResolvedValue({ permissions: { push: true } });
    const crypto = new IntegrationCredentialsCryptoService(new ConfigService({ INTEGRATION_TOKENS_MASTER_KEY: Buffer.alloc(32, 7).toString('base64') }));
        const executionQuery = { innerJoin: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(), distinct: vi.fn().mockReturnThis(), getRawMany: vi.fn(async () => executionRepos) };
    service = new AutomationRepairSettingsService(repo as never, { find: vi.fn().mockResolvedValue([{ lastSeenAt: new Date(), allowedRepositories: null }]) } as never,
      { findOneBy: vi.fn().mockResolvedValue({ id: 1, githubRepoOwner: 'ninja-van' }) } as never, crypto, { verifyToken: verify } as never,
      { find: vi.fn(async () => workflows) } as never, { createQueryBuilder: vi.fn(() => executionQuery) } as never, { servesProject } as never);
  });
  it('keeps scheduling off by default and requires an owner for daily queueing', async () => {
    expect((await service.get(1)).queueMode).toBe('manual');
    await expect(service.update(1, { ...behavior, queueMode: 'daily' })).rejects.toThrow(/owner/);
    const result = await service.update(1, { ...behavior, queueMode: 'daily', dailyTime: '04:00', timeZone: 'Asia/Jakarta' }, 5);
    expect(result).toMatchObject({ queueMode: 'daily', dailyTime: '04:00', timeZone: 'Asia/Jakarta', nextScheduledAt: expect.any(String) });
    expect(stored!.scheduledByUserId).toBe(5);
  });
  it('rejects unknown timezones and preserves an existing daily schedule on unrelated changes', async () => {
    await expect(service.update(1, { ...behavior, timeZone: 'bad-zone' })).rejects.toThrow(/timezone/);
    await service.update(1, { ...behavior, queueMode: 'daily' }, 5);
    const next = stored!.nextScheduledAt;
    await service.update(1, { ...behavior, queueMode: 'daily', baseBranch: 'develop' }, 5);
    expect(stored!.nextScheduledAt).toEqual(next);
    await service.update(1, { ...behavior, queueMode: 'manual' }, 5);
    expect(stored!.nextScheduledAt).toBeNull();
  });
  it('encrypts the credential at rest and never returns it in public settings', async () => {
    const result = await service.update(1, { ...behavior, publisherToken: 'test-publishing-token', autoPublishDraft: true });
    expect(stored!.publisherToken).toMatch(/^v1:/);
    expect(stored!.publisherToken).not.toContain('test-publishing-token');
    expect(JSON.stringify(result)).not.toContain('test-publishing-token');
    expect(result).not.toHaveProperty('enabled');
    expect(result).toMatchObject({ publisherTokenConfigured: true, workerOnline: true });
    expect(await service.publisherToken(1)).toBe('test-publishing-token');
    expect(verify).toHaveBeenCalledWith('test-publishing-token');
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
  it('preserves the encrypted credential when omitted and explicitly removes it', async () => {
    await service.update(1, { ...behavior, publisherToken: 'test-publishing-token' });
    const encrypted = stored!.publisherToken;
    await service.update(1, { ...behavior, baseBranch: 'develop' });
    expect(stored!.publisherToken).toBe(encrypted);
    await service.update(1, { ...behavior, clearPublisherToken: true });
    expect(await service.publisherToken(1)).toBeNull();
  });
  it('requires a credential for automatic publishing', async () => {
    await expect(service.update(1, { ...behavior, autoPublishDraft: true })).rejects.toThrow(/credential/);
    expect(stored).toBeNull();
  });
  it('does not save a credential whose GitHub identity cannot be verified', async () => {
    verify.mockRejectedValue(new Error('upstream secret response'));
    await expect(service.update(1, { ...behavior, publisherToken: 'test-publishing-token' })).rejects.toThrow(/could not be verified/);
    expect(stored).toBeNull();
  });
  it.each(['../master', 'master..bad', '-master', 'master//bad', 'master.lock', 'foo/.hidden', 'master;echo'])('rejects unsafe branch %s', (branch) => {
    expect(validRepairBranch(branch)).toBe(false);
  });
});
