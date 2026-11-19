import { Injectable, NotFoundException } from '@nestjs/common';
import { CucumberDestination } from '../../domain/cucumber-destination';
import { CucumberSourceCatalog } from '../../domain/cucumber-source-catalog';
import { CucumberFolderNode, JsonApiResource } from '../../domain/cucumber-source.types';
import { FolderCatalogFacade } from '../../public/folder-catalog.facade';
import { SyncFolderStructureDto } from './sync-folder-structure.dto';

@Injectable()
export class SyncCucumberFoldersUseCase {
  constructor(
    private readonly foldersService: FolderCatalogFacade,
    private readonly sourceCatalog: CucumberSourceCatalog,
    private readonly destination: CucumberDestination
  ) {}

  async execute(input: { testsaurusProjectId: number; body: SyncFolderStructureDto; userId?: number }): Promise<{ foldersCreated: number; foldersReused: number; folderIds: number[] }> {
    const { testsaurusProjectId, body, userId } = input;
    await this.destination.requireProjectTestSuite(testsaurusProjectId, body.testSuiteId);

    const destinationBase = await this.destination.resolveDestinationBase(
      testsaurusProjectId,
      body.testSuiteId,
      body.destinationParentFolderId,
      body.destinationNewFolderName,
    );

    const allFolders = await this.sourceCatalog.getAllFolders(body.cucumberProjectId, userId);

    const folderMap = new Map<string, JsonApiResource>();
    for (const folder of allFolders) {
      folderMap.set(folder.id, folder);
    }
    const forest = this.sourceCatalog.buildFolderForest(allFolders);

    const sourceFolders: CucumberFolderNode[] = [];
    const sourceFolderId = body.sourceFolderId?.trim();
    if (sourceFolderId) {
      if (!folderMap.has(sourceFolderId)) {
        throw new NotFoundException(`Source folder ${sourceFolderId} not found`);
      }
      const sourceNode = this.sourceCatalog.findFolderNodeById(forest, sourceFolderId);
      if (!sourceNode) {
        throw new NotFoundException(`Source folder ${sourceFolderId} not found`);
      }
      sourceFolders.push(sourceNode);
    } else {
      sourceFolders.push(...forest);
    }

    let foldersCreated = 0;
    let foldersReused = 0;
    const folderIdSet = new Set<number>();

    const syncFolder = async (node: CucumberFolderNode, parentFolderId: number | null) => {
      const folder = node.folder;
      const folderName = folder.attributes?.name ?? '';
      const existing = await this.destination.findExistingFolder(testsaurusProjectId, parentFolderId, folderName);

      let targetFolder: { id: number };
      if (existing) {
        targetFolder = existing;
        foldersReused++;
      } else {
        targetFolder = await this.foldersService.create(
          testsaurusProjectId,
          { name: folderName, testSuiteId: body.testSuiteId, parentId: parentFolderId ?? undefined },
        );
        foldersCreated++;
      }
      folderIdSet.add(targetFolder.id);

      for (const child of node.children) {
        await syncFolder(child, targetFolder.id);
      }
    };

    for (const sourceFolder of sourceFolders) {
      await syncFolder(sourceFolder, destinationBase?.id ?? null);
    }

    return { foldersCreated, foldersReused, folderIds: Array.from(folderIdSet) };
  }
}
