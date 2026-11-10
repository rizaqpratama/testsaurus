import { describe, expect, it, vi } from 'vitest';
import { ProjectBackupRestoreCoordinator } from './project-backup-restore';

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
  const participants = {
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
  };
  const coordinator = new ProjectBackupRestoreCoordinator(
    { clearProject: step('clear audit'), insertRestored: step('restore audit') } as never,
    {
      applyProjectSettings: step('project settings'), clearCatalog: step('clear catalog'),
      prepareRestore: step('prepare catalog', { testSuiteId: 1, folderIds: [], tagIds: [] }),
      restoreCases: step('restore cases', []),
    } as never,
    {
      clearMembers: step('clear members'),
      restoreMembers: async () => { calls.push('restore members'); if (failMembers) throw new Error('late failure'); return []; },
    } as never,
    { current: () => scope } as never,
    { transaction: async (operation: () => Promise<unknown>) => {
      calls.push('begin');
      try { const result = await operation(); calls.push('commit'); return result; }
      catch (error) { calls.push('rollback'); throw error; }
    } } as never,
    { delete: vi.fn(async (key: string) => { calls.push(`delete ${key}`); }) } as never,
    participants as never,
  );
  const restore = () => coordinator.restore({
    projectId: 1, project: { name: 'Project', githubRepoOwner: null }, bundle: bundle as never, actorUserId: null,
    validation: { canRestore: true, warnings: ['kept'], unmatchedMemberEmails: ['a@x.test'], unmatchedChatUserEmails: [] } as never,
  });
  return { calls, participants, restore, uploadedKeys };
}

describe('project backup restore coordinator', () => {
  it('owns restore order and performs knowledge work only after commit', async () => {
    const { calls, restore } = fixture();
    const result = await restore();
    expect(calls).toEqual([
      'begin', 'project settings', 'clear audit', 'clear intelligence', 'clear execution',
      'clear catalog', 'clear members', 'prepare catalog', 'restore profiles',
      'restore cases', 'restore runs', 'restore dashboard', 'restore reporting',
      'restore knowledge', 'restore members', 'restore chat', 'restore audit',
      'commit', 'post commit',
    ]);
    expect(result).toMatchObject({ projectId: 1, projectName: 'Project', warnings: ['kept'], skippedMemberEmails: ['a@x.test'], skippedChatUserEmails: [] });
  });

  it('rolls back a late participant failure and cleans only uploaded objects', async () => {
    const { calls, restore, uploadedKeys } = fixture(true);
    await expect(restore()).rejects.toThrow('late failure');
    expect(uploadedKeys).toEqual(['new-object']);
    expect(calls).toContain('rollback');
    expect(calls).toContain('delete new-object');
    expect(calls).not.toContain('restore chat');
    expect(calls).not.toContain('post commit');
  });

  it('does not remove committed files when post-commit knowledge work fails', async () => {
    const { calls, participants, restore } = fixture();
    participants.intelligenceParticipant.afterRestore = async () => { calls.push('post commit'); throw new Error('indexing failed'); };
    await expect(restore()).rejects.toThrow('indexing failed');
    expect(calls).toContain('commit');
    expect(calls).not.toContain('rollback');
    expect(calls).not.toContain('delete new-object');
  });
});
