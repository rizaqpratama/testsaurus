import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { IdentityModule } from '../src/identity/identity.module';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { ProjectOwnershipRegistry } from '../src/identity/public/project-ownership.registry';
import { ProjectScopeGuard } from '../src/identity/public/project-scope.guard';
import { IntelligenceModule } from '../src/intelligence/intelligence.module';
import { DatabaseModule } from '../src/platform/database/database.module';
import { TestExecutionModule } from '../src/test-execution/test-execution.module';
import { TestManagementModule } from '../src/test-management/test-management.module';
import { AutomationHealthEvidenceRegistry } from '../src/test-management/public/automation-health-evidence.registry';
import { ExecutionAutomationHealthFacade } from '../src/test-execution/public/execution-automation-health.facade';
import { ExecutionProjectBackupFacade } from '../src/test-execution/public/execution-project-backup.facade';
import { IdentityAuditActivityFacade } from '../src/identity/public/identity-audit-activity.facade';
import { IntelligenceProjectBackupFacade } from '../src/intelligence/public/intelligence-project-backup.facade';
import { ProjectBackupParticipants } from '../src/test-management/public/project-backup-participants';

// The composition only wires providers; HTML conversion is not exercised and the parser's CommonJS namespace import cannot be constructed by vitest.
vi.mock('../src/intelligence/domain/confluence-html-parser', () => ({ ConfluenceHtmlParser: class {} }));

const repository = {
  find: vi.fn().mockResolvedValue([]),
  count: vi.fn().mockResolvedValue(1),
  findOne: vi.fn().mockResolvedValue(null),
  save: vi.fn(async (value) => value),
  create: vi.fn((value) => value),
  createQueryBuilder: vi.fn(() => ({
    where: vi.fn().mockReturnThis(), orWhere: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue({ affected: 0 }),
    getCount: vi.fn().mockResolvedValue(0),
  })),
};
const dataSource = { options: { type: 'postgres' }, entityMetadatas: [], getRepository: vi.fn(() => repository) };

// Platform now owns the connection, so the real DatabaseModule is replaced by a fixture;
// configuration and the in-memory cache come from PlatformModule unchanged.
@Global()
@Module({
  providers: [{ provide: DataSource, useValue: dataSource }],
  exports: [DataSource],
})
class DatabaseFixtureModule {}

describe('Identity context composition', () => {
  it('initializes auth and all owner resolvers without duplicate registration or a context module cycle', async () => {
    const module = await Test.createTestingModule({
      imports: [IdentityModule, TestManagementModule, TestExecutionModule, IntelligenceModule],
    }).overrideModule(DatabaseModule).useModule(DatabaseFixtureModule).overrideProvider(ConfigService).useValue({
      get: (key: string) => ({ AUTH0_DOMAIN: 'auth.example.test', AUTH0_AUDIENCE: 'testsaurus' })[key],
    }).compile();
    try {
      await module.init();
      expect(module.get(IdentityFacade)).toBeDefined();
      expect(module.get(ProjectScopeGuard)).toBeDefined();
      // Each owning context registers its own participant; nothing is left to application composition.
      const participants = module.get(ProjectBackupParticipants);
      expect(participants.executionParticipant).toBe(module.get(ExecutionProjectBackupFacade));
      expect(participants.intelligenceParticipant).toBe(module.get(IntelligenceProjectBackupFacade));
      const healthEvidence = module.get(AutomationHealthEvidenceRegistry).readers();
      expect(healthEvidence.execution).toBe(module.get(ExecutionAutomationHealthFacade));
      expect(healthEvidence.audit).toBe(module.get(IdentityAuditActivityFacade));
      const registry = module.get(ProjectOwnershipRegistry);
      for (const kind of ['Folder', 'TestRun', 'AiChatSession'] as const) {
        repository.findOne.mockClear();
        await expect(registry.resolve({ kind, id: 1 })).resolves.toBeNull();
        expect(repository.findOne).toHaveBeenCalledTimes(1);
      }
    } finally {
      await module.close();
    }
  });
});
