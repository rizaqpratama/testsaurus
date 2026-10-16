import { describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { AutomationRepairPublishingCredentials } from './automation-repair-publishing-credentials.service';

describe('platform repair publishing credentials', () => {
  it.each([undefined, '', '  ', 'invalid token'])('reports unavailable configuration without returning a secret (%s)', async (value) => {
    const provider = new AutomationRepairPublishingCredentials(new ConfigService({ AUTOMATION_REPAIR_GITHUB_TOKEN: value }));
    expect(provider.isConfigured()).toBe(false);
    await expect(provider.tokenForRepository('team/tests')).rejects.toThrow(/platform administrator/);
  });

  it('resolves the server identity for any valid workflow repository', async () => {
    const provider = new AutomationRepairPublishingCredentials(new ConfigService({ AUTOMATION_REPAIR_GITHUB_TOKEN: ' platform-test-token\n' }));
    expect(provider.isConfigured()).toBe(true);
    expect(await provider.tokenForRepository('team/tests')).toBe('platform-test-token');
    expect(await provider.tokenForRepository('other/tests')).toBe('platform-test-token');
    await expect(provider.tokenForRepository('../invalid')).rejects.toThrow(/Invalid/);
  });
});
