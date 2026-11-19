import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemIntegrationCredentialsFacade } from '../src/identity/public/system-integration-credentials.facade';
import { JiraService } from '../src/intelligence/adapters/jira.service';
import { JiraCommentClient } from '../src/test-execution/adapters/issue-tracker/jira-comment.client';

describe('JiraService', () => {
  const buildService = async (envValues: Record<string, string | undefined>): Promise<JiraService> => {
    const config = { get: vi.fn((key: string) => envValues[key]) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [SystemIntegrationCredentialsFacade, JiraService, { provide: ConfigService, useValue: config }],
    }).compile();
    return module.get<JiraService>(JiraService);
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('base URL resolution', () => {
    it('always requests the system-configured JIRA_BASE_URL, ignoring any baseUrl a caller passes in creds', async () => {
      const service = await buildService({ JIRA_BASE_URL: 'https://trusted.atlassian.net' });
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ fields: { summary: 'A ticket' } }),
      } as any);

      // JiraService's creds type no longer has a baseUrl field, but nothing at runtime stops a
      // stale/untyped caller from including one — the fix must ignore it regardless.
      const creds = { token: 'user-token', userEmail: 'user@trusted.com', baseUrl: 'https://evil.attacker.example' } as any;

      await service.getTicket('PROJ-123', creds);

      expect(global.fetch).toHaveBeenCalledTimes(1);
      const [url] = (global.fetch as any).mock.calls[0];
      expect(url.startsWith('https://trusted.atlassian.net/')).toBe(true);
      expect(url).not.toContain('evil.attacker.example');
    });

    it('never sends the Authorization header to a host other than the system JIRA_BASE_URL', async () => {
      const service = new JiraCommentClient({ get: () => 'https://trusted.atlassian.net' } as any);
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'c1' }),
      } as any);

      const creds = { token: 'user-token', userEmail: 'user@trusted.com', baseUrl: 'https://evil.attacker.example' } as any;

      await service.postComment('PROJ-123', 'hello', creds);

      const [url, options] = (global.fetch as any).mock.calls[0];
      expect(url.startsWith('https://trusted.atlassian.net/')).toBe(true);
      // trusted.atlassian.net is detected as Jira Cloud, so Basic auth (email:token) is used —
      // the point of this assertion is that it is scoped to the trusted host, not the evil one.
      expect(options.headers.Authorization).toBe(
        `Basic ${Buffer.from('user@trusted.com:user-token').toString('base64')}`,
      );
    });

    it('throws ServiceUnavailableException when JIRA_BASE_URL is not configured, even with a per-user token', async () => {
      const service = await buildService({});
      const creds = { token: 'user-token', userEmail: 'user@trusted.com' };

      await expect(service.getTicket('PROJ-1', creds)).rejects.toThrow('Jira integration not configured');
    });

    it('uses JIRA_BASE_URL for per-user-token requests even when no system bot account is configured', async () => {
      const service = await buildService({ JIRA_BASE_URL: 'https://trusted.atlassian.net' });
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ fields: { summary: 'A ticket' } }),
      } as any);

      await service.getTicket('PROJ-123', { token: 'user-token', userEmail: 'user@trusted.com' });

      const [url] = (global.fetch as any).mock.calls[0];
      expect(url.startsWith('https://trusted.atlassian.net/')).toBe(true);
    });
  });
});
