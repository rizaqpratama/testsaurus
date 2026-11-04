import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CucumberFolder, CucumberScenario, CucumberMigrationState as MigrationStateData } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { CucumberMigrationSkip } from '../../cucumber-import/cucumber-migration-skip.entity';
import { TestCaseMetadata } from '../../test-cases/test-case-metadata.entity';
import { TestCase } from '../../test-cases/test-case.entity';
import { CucumberSourceCatalog } from './cucumber-source-catalog';
import { ImportedScenarioRow, MAX_FOLDER_SKIP_DEPTH } from './cucumber-source.types';

@Injectable()
export class CucumberMigrationState {
  constructor(
    @InjectRepository(CucumberMigrationSkip) private readonly skipRepo: Repository<CucumberMigrationSkip>,
    @InjectRepository(TestCaseMetadata) private readonly metaRepo: Repository<TestCaseMetadata>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly sourceCatalog: CucumberSourceCatalog
  ) {}

  getStateGenerationKey(projectId: number, cucumberProjectId: string): string {
    return `cucumber:state:gen:${projectId}:${cucumberProjectId}`;
  }

  async getStateGeneration(projectId?: number, cucumberProjectId?: string): Promise<number> {
    if (!projectId || !cucumberProjectId) return 0;
    return (await this.cache.get<number>(this.getStateGenerationKey(projectId, cucumberProjectId))) ?? 0;
  }

  async bumpStateGeneration(projectId: number, cucumberProjectId: string): Promise<void> {
    await this.cache.set(this.getStateGenerationKey(projectId, cucumberProjectId), Date.now(), 3_600_000);
  }

  async getImportedScenarioRows(
    testsaurusProjectId: number,
    cucumberProjectId: string,
    scenarioIds: string[],
  ): Promise<ImportedScenarioRow[]> {
    if (!scenarioIds.length) return [];

    return this.metaRepo
      .createQueryBuilder('scenarioMeta')
      .innerJoin(
        TestCaseMetadata,
        'projectMeta',
        'projectMeta.testCaseId = scenarioMeta.testCaseId AND projectMeta.key = :projectKey AND projectMeta.value = :cucumberProjectId',
        {
          projectKey: 'cucumberStudioProjectId',
          cucumberProjectId,
        },
      )
      .innerJoin(
        TestCase,
        'tc',
        'tc.id = scenarioMeta.testCaseId AND tc.projectId = :testsaurusProjectId',
        { testsaurusProjectId },
      )
      .select('scenarioMeta.value', 'scenarioId')
      .addSelect('tc.id', 'testCaseId')
      .where('scenarioMeta.key = :scenarioKey', { scenarioKey: 'cucumberStudioId' })
      .andWhere('scenarioMeta.value IN (:...scenarioIds)', { scenarioIds })
      .getRawMany<ImportedScenarioRow>();
  }

  async getSkipMaps(testsaurusProjectId: number, cucumberProjectId: string) {
    const rows = await this.skipRepo.find({
      where: { projectId: testsaurusProjectId, cucumberProjectId },
      order: { createdAt: 'ASC' },
    });

    const folderSkips = new Map<string, CucumberMigrationSkip>();
    const scenarioSkips = new Map<string, CucumberMigrationSkip>();

    for (const row of rows) {
      if (row.entityType === 'folder') folderSkips.set(row.entityId, row);
      if (row.entityType === 'scenario') scenarioSkips.set(row.entityId, row);
    }

    return { folderSkips, scenarioSkips };
  }

  findFolderSkip(
    folderId: string,
    folderParentMap: Map<string, string | null>,
    folderSkips: Map<string, CucumberMigrationSkip>,
  ): { row: CucumberMigrationSkip; mode: 'direct' | 'inherited' } | null {
    let currentId: string | null = folderId;
    let depth = 0;

    while (currentId && depth < MAX_FOLDER_SKIP_DEPTH) {
      const row = folderSkips.get(currentId);
      if (row) {
        return {
          row,
          mode: currentId === folderId ? 'direct' : 'inherited',
        };
      }
      currentId = folderParentMap.get(currentId) ?? null;
      depth++;
    }

    return null;
  }

  async getScenarioMigrationStates(
    testsaurusProjectId: number,
    cucumberProjectId: string,
    scenarios: Pick<CucumberScenario, 'id' | 'folderId'>[],
  ): Promise<Map<string, MigrationStateData>> {
    const importedRows = await this.getImportedScenarioRows(
      testsaurusProjectId,
      cucumberProjectId,
      scenarios.map((scenario) => scenario.id),
    );
    const importedMap = new Map<string, number>();
    for (const row of importedRows) {
      importedMap.set(String(row.scenarioId), Number(row.testCaseId));
    }

    const { folderSkips, scenarioSkips } = await this.getSkipMaps(testsaurusProjectId, cucumberProjectId);
    const folderParentMap =
      folderSkips.size > 0 ? await this.sourceCatalog.getFolderParentMap(cucumberProjectId) : new Map<string, string | null>();

    const stateMap = new Map<string, MigrationStateData>();

    for (const scenario of scenarios) {
      const importedTestCaseId = importedMap.get(scenario.id);
      if (importedTestCaseId) {
        stateMap.set(scenario.id, {
          status: 'imported',
          testsaurusTestCaseId: importedTestCaseId,
        });
        continue;
      }

      const scenarioSkip = scenarioSkips.get(scenario.id);
      if (scenarioSkip) {
        stateMap.set(scenario.id, {
          status: 'skipped',
          skipSource: 'scenario',
          skipMode: 'direct',
          skipReason: scenarioSkip.reason,
        });
        continue;
      }

      const folderSkip = this.findFolderSkip(scenario.folderId, folderParentMap, folderSkips);
      if (folderSkip) {
        stateMap.set(scenario.id, {
          status: 'skipped',
          skipSource: 'folder',
          skipMode: folderSkip.mode,
          skipReason: folderSkip.row.reason,
        });
        continue;
      }

      stateMap.set(scenario.id, { status: 'pending' });
    }

    return stateMap;
  }

  async annotateFolders(
    folders: CucumberFolder[],
    testsaurusProjectId?: number,
    cucumberProjectId?: string,
  ): Promise<CucumberFolder[]> {
    if (!testsaurusProjectId || !cucumberProjectId || folders.length === 0) return folders;

    const { folderSkips } = await this.getSkipMaps(testsaurusProjectId, cucumberProjectId);
    if (folderSkips.size === 0) return folders;

    const folderParentMap = await this.sourceCatalog.getFolderParentMap(cucumberProjectId);

    return folders.map((folder) => {
      const folderSkip = this.findFolderSkip(folder.id, folderParentMap, folderSkips);
      if (!folderSkip) {
        return { ...folder, migration: { status: 'pending' } };
      }

      return {
        ...folder,
        migration: {
          status: 'skipped',
          skipSource: 'folder',
          skipMode: folderSkip.mode,
          skipReason: folderSkip.row.reason,
        },
      };
    });
  }

  async annotateScenarios(
    testsaurusProjectId: number,
    cucumberProjectId: string,
    scenarios: CucumberScenario[],
  ): Promise<CucumberScenario[]> {
    if (scenarios.length === 0) return scenarios;

    const states = await this.getScenarioMigrationStates(
      testsaurusProjectId,
      cucumberProjectId,
      scenarios.map((scenario) => ({ id: scenario.id, folderId: scenario.folderId })),
    );

    return scenarios.map((scenario) => ({
      ...scenario,
      migration: states.get(scenario.id) ?? { status: 'pending' },
    }));
  }
}
