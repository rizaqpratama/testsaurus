import { Injectable, NotFoundException } from '@nestjs/common';
import { CucumberImportResult, CucumberScenario, CucumberTag, TestCaseAutomationCoverage } from '@testsaurus/shared';
import { CucumberDestination } from '../../domain/cucumber-destination';
import { CucumberMigrationState } from '../../domain/cucumber-migration-state';
import { CucumberScenariosQuery } from '../../domain/cucumber-scenarios-query';
import { CucumberSourceCatalog } from '../../domain/cucumber-source-catalog';
import { AuditActor, CucumberFolderNode, JsonApiResource, PATH_SEPARATOR, normalizePriority } from '../../domain/cucumber-source.types';
import { CatalogCasesFacade } from '../../public/catalog-cases.facade';
import { CucumberImportBodyDto } from './cucumber-import-body.dto';

@Injectable()
export class ImportCucumberScenariosUseCase {
  constructor(
    private readonly testCasesService: CatalogCasesFacade,
    private readonly sourceCatalog: CucumberSourceCatalog,
    private readonly state: CucumberMigrationState,
    private readonly destination: CucumberDestination,
    private readonly scenarios: CucumberScenariosQuery
  ) {}

  async execute(input: { testsaurusProjectId: number; body: CucumberImportBodyDto; actor: AuditActor }): Promise<CucumberImportResult> {
    const { testsaurusProjectId, body, actor } = input;
    await this.destination.requireProjectTestSuite(testsaurusProjectId, body.testSuiteId);

    if (body.importMode === 'whole-folder-tree') {
      return this.importWholeFolderTree(testsaurusProjectId, body, actor);
    }

    return this.importSelectedScenarios(testsaurusProjectId, body, actor);
  }

  private async importWholeFolderTree(
    testsaurusProjectId: number,
    body: CucumberImportBodyDto,
    actor: AuditActor,
  ): Promise<CucumberImportResult> {
    const result: CucumberImportResult = {
      imported: 0,
      skipped: 0,
      folderIds: [],
      foldersCreated: 0,
      foldersReused: 0,
      testCasesImported: 0,
      failures: [],
    };

    const sourceFolderId = body.sourceFolderId?.trim();

    const destinationBase = await this.destination.resolveDestinationBase(
      testsaurusProjectId,
      body.testSuiteId,
      body.destinationParentFolderId,
      body.destinationNewFolderName,
    );

    // Get all folders from Cucumber Studio
    const allFolders = await this.sourceCatalog.getAllFolders(body.cucumberProjectId, actor.id ?? undefined);

    // Build parent-child relationships
    const folderMap = new Map<string, JsonApiResource>();
    for (const folder of allFolders) {
      folderMap.set(folder.id, folder);
    }
    const forest = this.sourceCatalog.buildFolderForest(allFolders);

    // Determine source folders: either a single source folder or all root folders
    const sourceFolders: CucumberFolderNode[] = [];
    if (sourceFolderId) {
      const sourceNode = this.sourceCatalog.findFolderNodeById(forest, sourceFolderId);
      if (!sourceNode) {
        throw new NotFoundException(`Source folder ${sourceFolderId} not found`);
      }
      sourceFolders.push(sourceNode);
    } else {
      sourceFolders.push(...forest);
    }

    // Pre-collect all scenarios from the entire subtree to batch migration states
    const scenariosByFolder = new Map<string, CucumberScenario[]>();
    const allScenarios: CucumberScenario[] = [];
    const folderQueue: CucumberFolderNode[] = [...sourceFolders];
    while (folderQueue.length > 0) {
      const node = folderQueue.shift()!;
      const folder = node.folder;
      const scenarios = await this.scenarios.listScenarios(body.cucumberProjectId, {
        folderId: folder.id,
        perPage: 10000,
        userId: actor.id ?? undefined,
      });
      scenariosByFolder.set(folder.id, scenarios.data);
      allScenarios.push(...scenarios.data);
      folderQueue.push(...node.children);
    }

    const states = await this.state.getScenarioMigrationStates(
      testsaurusProjectId,
      body.cucumberProjectId,
      allScenarios.map((s) => ({ id: s.id, folderId: s.folderId })),
    );

    const folderIdSet = new Set<number>();

    // Recursively traverse the subtree
    const importFolder = async (node: CucumberFolderNode, parentFolderId: number | null, pathSegments: string[]) => {
      const folder = node.folder;
      let currentPath: string[] = [];
      try {
        const folderName = folder.attributes?.name ?? '';
        currentPath = [...pathSegments, folderName];
        const { folder: targetFolder, created } = await this.destination.findOrCreateFolder(
          testsaurusProjectId,
          body.testSuiteId,
          parentFolderId,
          folderName,
        );

        if (created) {
          result.foldersCreated++;
        } else {
          result.foldersReused++;
        }
        folderIdSet.add(targetFolder.id);

        const scenarios = scenariosByFolder.get(folder.id) ?? [];
        for (const scenario of scenarios) {
          const state = states.get(scenario.id) ?? { status: 'pending' as const };
          if (state.status !== 'pending') {
            result.skipped++;
            continue;
          }

          try {
            await this.importSingleScenario(
              scenario,
              targetFolder.id,
              body.cucumberProjectId,
              new Map(),
              result,
              actor,
              testsaurusProjectId,
            );
          } catch (err: any) {
            result.failures.push({
              scenarioId: scenario.id,
              sourceFolderPath: currentPath,
              message: err?.message ?? 'Unknown error',
            });
          }
        }

        // Recursively process children
        for (const child of node.children) {
          await importFolder(child, targetFolder.id, currentPath);
        }
      } catch (err: any) {
        result.failures.push({
          scenarioId: '',
          sourceFolderPath: currentPath,
          message: `Folder import failed: ${err?.message ?? 'Unknown error'}`,
        });
      }
    };

    for (const sourceFolder of sourceFolders) {
      await importFolder(sourceFolder, destinationBase?.id ?? null, []);
    }

    if (result.imported > 0 || result.skipped > 0) {
      await this.state.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
    }

    result.folderIds = Array.from(folderIdSet);
    return result;
  }

  private async importSelectedScenarios(
    testsaurusProjectId: number,
    body: CucumberImportBodyDto,
    actor: AuditActor,
  ): Promise<CucumberImportResult> {
    const result: CucumberImportResult = {
      imported: 0,
      skipped: 0,
      folderIds: [],
      foldersCreated: 0,
      foldersReused: 0,
      testCasesImported: 0,
      failures: [],
    };

    const destinationBase = await this.destination.resolveDestinationBase(
      testsaurusProjectId,
      body.testSuiteId,
      body.destinationParentFolderId,
      body.destinationNewFolderName,
    );

    const hydratedTags = await this.sourceCatalog.hydrateScenarioTags(
      body.cucumberProjectId,
      body.scenarios.map((scenario) => scenario.id),
      actor.id ?? undefined,
    );

    const states = await this.state.getScenarioMigrationStates(
      testsaurusProjectId,
      body.cucumberProjectId,
      body.scenarios.map((scenario) => ({ id: scenario.id, folderId: scenario.folderId })),
    );

    // Group scenarios by path
    const grouped = new Map<string, CucumberScenario[]>();
    for (const scenario of body.scenarios) {
      const state = states.get(scenario.id) ?? { status: 'pending' as const };
      if (state.status !== 'pending') {
        result.skipped++;
        continue;
      }

      const path = body.scenarioFolderPaths?.[scenario.id] ?? [];
      const key = path.join(PATH_SEPARATOR);
      const bucket = grouped.get(key) ?? [];
      bucket.push(scenario);
      grouped.set(key, bucket);
    }

    const folderIdSet = new Set<number>();

    for (const [key, scenarios] of grouped.entries()) {
      const pathSegments = key ? key.split(PATH_SEPARATOR) : [];
      const { folder: leafFolder, created, reused, folderIds } = await this.destination.resolveMirroredFolderPath(
        testsaurusProjectId,
        body.testSuiteId,
        destinationBase?.id ?? null,
        pathSegments,
      );

      result.foldersCreated += created;
      result.foldersReused += reused;
      for (const id of folderIds) {
        folderIdSet.add(id);
      }

      for (const scenario of scenarios) {
        try {
          await this.importSingleScenario(
            scenario,
            leafFolder?.id ?? destinationBase?.id ?? null,
            body.cucumberProjectId,
            hydratedTags,
            result,
            actor,
            testsaurusProjectId,
          );
        } catch (err: any) {
          result.failures.push({ scenarioId: scenario.id, sourceFolderPath: pathSegments, message: err?.message ?? 'Unknown error' });
        }
      }
    }

    if (result.imported > 0 || result.skipped > 0) {
      await this.state.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
    }

    result.folderIds = Array.from(folderIdSet);
    return result;
  }

  private async importSingleScenario(
    scenario: CucumberScenario,
    targetFolderId: number | null,
    cucumberProjectId: string,
    hydratedTags: Map<string, CucumberTag[]>,
    result: CucumberImportResult,
    actor: AuditActor,
    testsaurusProjectId: number,
  ): Promise<void> {
    const scenarioTags = scenario.tags?.length ? scenario.tags : (hydratedTags.get(scenario.id) ?? []);
    const automationTestCoverage = this.mapCoverageTagToAutomationStatus(scenarioTags);
    const metadata = this.deduplicateMetadataByKey([
      { key: 'cucumberStudioId', value: scenario.id },
      { key: 'cucumberStudioProjectId', value: cucumberProjectId },
      ...(scenario.folderName ? [{ key: 'cucumberStudioFolder', value: scenario.folderName }] : []),
      ...scenarioTags.map((tag) => ({ key: `cucumber_tag_${tag.key}`, value: tag.value })),
    ]);

    if (targetFolderId !== null) {
      await this.testCasesService.create(targetFolderId, {
        title: scenario.name,
        content: scenario.content,
        status: 'draft',
        priority: normalizePriority(scenario.priority),
        automationTestCoverage,
        metadata,
      }, actor);
    } else {
      await this.testCasesService.createInProjectRoot(testsaurusProjectId, {
        title: scenario.name,
        content: scenario.content,
        status: 'draft',
        priority: normalizePriority(scenario.priority),
        automationTestCoverage,
        metadata,
      }, actor);
    }

    result.imported++;
    result.testCasesImported++;
  }

  private deduplicateMetadataByKey(metadata: Array<{ key: string; value: string }>): Array<{ key: string; value: string }> {
    const seen = new Set<string>();
    const deduped: Array<{ key: string; value: string }> = [];

    for (const item of metadata) {
      if (seen.has(item.key)) continue;
      seen.add(item.key);
      deduped.push(item);
    }

    return deduped;
  }

  private mapCoverageTagToAutomationStatus(tags: CucumberTag[]): TestCaseAutomationCoverage {
    const coverageTag = tags.find((tag) => tag.key.toLowerCase() === 'coverage');
    const raw = coverageTag?.value?.trim().toLowerCase() ?? '';

    switch (raw) {
      case 'auto':
        return 'auto';
      case 'modified':
        return 'modified';
      case 'stale':
        return 'stale';
      case 'skipped':
        return 'skipped';
      case 'manual':
      case '':
        return 'manual';
      default:
        return 'other';
    }
  }
}
