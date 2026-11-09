import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { IdentityModule } from '../src/identity/identity.module';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { ProjectOwnershipRegistry } from '../src/identity/public/project-ownership.registry';
import { ProjectScopeGuard } from '../src/identity/public/project-scope.guard';
import { IntelligenceModule } from '../src/intelligence/intelligence.module';
import { TestExecutionModule } from '../src/test-execution/test-execution.module';
import { TestManagementModule } from '../src/test-management/test-management.module';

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

@Global()
@Module({
  providers: [
    { provide: DataSource, useValue: dataSource },
    { provide: CACHE_MANAGER, useValue: { get: vi.fn(), set: vi.fn(), del: vi.fn() } },
  ],
  exports: [DataSource, CACHE_MANAGER],
})
class InfrastructureFixtureModule {}

describe('Identity context composition', () => {
  it('initializes auth and all owner resolvers without duplicate registration or a context module cycle', async () => {
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), InfrastructureFixtureModule, IdentityModule, TestManagementModule, TestExecutionModule, IntelligenceModule],
    }).overrideProvider(ConfigService).useValue({
      get: (key: string) => ({ AUTH0_DOMAIN: 'auth.example.test', AUTH0_AUDIENCE: 'testsaurus' })[key],
    }).compile();
    try {
      await module.init();
      expect(module.get(IdentityFacade)).toBeDefined();
      expect(module.get(ProjectScopeGuard)).toBeDefined();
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
