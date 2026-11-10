import { BadRequestException } from '@nestjs/common';
import JSZip = require('jszip');
import { describe, expect, it, vi } from 'vitest';
import { ProjectBackupsService } from './project-backups.service';

function fixture(failMembers = false) {
  const calls: string[] = [];
  const uploadedKeys: string[] = [];
  const scope = {};
  const bundle = {
    project: {}, folders: [], tags: [], generationProfiles: [], testCases: [], testRuns: [],
    projectDashboard: null, automationReportingTestRunIds: [], knowledgeDocuments: [],
    members: [], aiChatSessions: [], aiChatFeedback: [], auditLogs: [{ entityType: 'TestCase', entityId: 9, action: 'created' }],
    files: new Map(),
  };
  const step = (name: string, result?: unknown) => async () => { calls.push(name); return result; };
  const service = Object.assign(Object.create(ProjectBackupsService.prototype), {
    getProject: async () => ({ name: 'Project', githubRepoOwner: null }),
    loadBundle: async () => bundle,
    buildValidation: async () => ({ canRestore: true, warnings: [], unmatchedMemberEmails: [], unmatchedChatUserEmails: [] }),
    transactions: { current: () => scope },
    dataSource: { transaction: async (operation: () => Promise<unknown>) => {
      calls.push('begin');
      try { const result = await operation(); calls.push('commit'); return result; }
      catch (error) { calls.push('rollback'); throw error; }
    } },
    catalog: {
      applyProjectSettings: step('project settings'), clearCatalog: step('clear catalog'),
      prepareRestore: step('prepare catalog', { testSuiteId: 1, folderIds: [], tagIds: [] }),
      restoreCases: step('restore cases', []),
    },
    auditLedger: { clearProject: step('clear audit'), insertRestored: step('restore audit') },
    identity: {
      clearMembers: step('clear members'),
      restoreMembers: async () => { calls.push('restore members'); if (failMembers) throw new Error('late failure'); return []; },
    },
    participants: {
      executionParticipant: {
        clearProject: step('clear execution'),
        restoreRuns: step('restore runs', { runIds: new Map(), itemIds: new Map() }),
        restoreDashboard: step('restore dashboard'), restoreReporting: step('restore reporting'),
      },
      intelligenceParticipant: {
        clearProject: step('clear intelligence'), restoreProfiles: step('restore profiles'),
        restoreKnowledge: async (_scope: unknown, _projectId: number, _docs: unknown, _files: unknown, keys: string[]) => {
          calls.push('restore knowledge'); keys.push('new-object'); uploadedKeys.push('new-object'); return [];
        },
        restoreChat: step('restore chat'), afterRestore: step('post commit'),
      },
    },
    storage: { delete: vi.fn(async (key: string) => { calls.push(`delete ${key}`); }) },
  }) as any;
  return { calls, service, uploadedKeys };
}

describe('project backup coordinator', () => {
  it('owns restore order and performs knowledge work only after commit', async () => {
    const { calls, service } = fixture();
    await service.restore(1, Buffer.from('archive'));
    expect(calls).toEqual([
      'begin', 'project settings', 'clear audit', 'clear intelligence', 'clear execution',
      'clear catalog', 'clear members', 'prepare catalog', 'restore profiles',
      'restore cases', 'restore runs', 'restore dashboard', 'restore reporting',
      'restore knowledge', 'restore members', 'restore chat', 'restore audit',
      'commit', 'post commit',
    ]);
  });

  it('rolls back a late participant failure and cleans only uploaded objects', async () => {
    const { calls, service, uploadedKeys } = fixture(true);
    await expect(service.restore(1, Buffer.from('archive'))).rejects.toThrow('late failure');
    expect(uploadedKeys).toEqual(['new-object']);
    expect(calls).toContain('rollback');
    expect(calls).toContain('delete new-object');
    expect(calls).not.toContain('restore chat');
    expect(calls).not.toContain('post commit');
  });

  it('does not remove committed files when post-commit knowledge work fails', async () => {
    const { calls, service } = fixture();
    service.participants.intelligenceParticipant.afterRestore = async () => { calls.push('post commit'); throw new Error('indexing failed'); };
    await expect(service.restore(1, Buffer.from('archive'))).rejects.toThrow('indexing failed');
    expect(calls).toContain('commit');
    expect(calls).not.toContain('rollback');
    expect(calls).not.toContain('delete new-object');
  });

  it('rejects an unreadable archive as a bad request', async () => {
    const service = Object.create(ProjectBackupsService.prototype) as any;
    await expect(service.loadBundle(Buffer.from('PK invalid truncated E2E archive'))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a manifest that is not valid JSON as a bad request', async () => {
    const service = Object.create(ProjectBackupsService.prototype) as any;
    const buffer = await new JSZip().file('manifest.json', '{not json').generateAsync({ type: 'nodebuffer' });
    await expect(service.loadBundle(buffer)).rejects.toBeInstanceOf(BadRequestException);
  });
});
