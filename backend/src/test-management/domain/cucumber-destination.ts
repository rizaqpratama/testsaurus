import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Folder } from '../../folders/folder.entity';
import { TestSuite } from '../../test-suites/test-suite.entity';

@Injectable()
export class CucumberDestination {
  constructor(
    @InjectRepository(Folder) private readonly folderRepo: Repository<Folder>,
    @InjectRepository(TestSuite) private readonly testSuiteRepo: Repository<TestSuite>
  ) {}

  async requireProjectTestSuite(projectId: number, testSuiteId: number): Promise<TestSuite> {
    const suite = await this.testSuiteRepo.findOne({ where: { id: testSuiteId, projectId } });
    if (!suite) throw new NotFoundException(`TestSuite #${testSuiteId} not found`);
    return suite;
  }

  async requireProjectFolder(projectId: number, folderId: number): Promise<Folder> {
    const folder = await this.folderRepo.findOne({ where: { id: folderId, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${folderId} not found`);
    return folder;
  }

  normalizeFolderName(name: string): string {
    return name.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  async findExistingFolder(projectId: number, parentId: number | null, name: string): Promise<Folder | null> {
    const siblings = await this.folderRepo.find({
      where: { projectId, parentId },
    });
    const normalized = this.normalizeFolderName(name);
    return siblings.find((folder) => this.normalizeFolderName(folder.name) === normalized) ?? null;
  }

  async findOrCreateFolder(projectId: number, testSuiteId: number, parentId: number | null, name: string): Promise<{ folder: Folder; created: boolean }> {
    const trimmedName = name.trim();
    const existing = await this.findExistingFolder(projectId, parentId, trimmedName);
    if (existing) return { folder: existing, created: false };

    const created = await this.folderRepo.save(
      this.folderRepo.create({ projectId, testSuiteId, parentId, name: trimmedName, position: 0 }),
    );
    return { folder: created, created: true };
  }

  async resolveDestinationBase(
    projectId: number,
    testSuiteId: number,
    destinationParentFolderId?: number | null,
    destinationNewFolderName?: string | null,
  ): Promise<Folder | null> {
    const parentFolder = destinationParentFolderId
      ? await this.requireProjectFolder(projectId, destinationParentFolderId)
      : null;

    if (parentFolder && parentFolder.testSuiteId !== testSuiteId) {
      throw new BadRequestException(
        `Folder #${parentFolder.id} does not belong to test suite #${testSuiteId}`,
      );
    }

    const trimmedNewFolderName = destinationNewFolderName?.trim();
    if (!trimmedNewFolderName) return parentFolder;

    const segments = trimmedNewFolderName.split('/').map((s) => s.trim()).filter(Boolean);
    const { folder } = await this.resolveMirroredFolderPath(
      projectId,
      testSuiteId,
      parentFolder?.id ?? null,
      segments,
    );
    return folder;
  }

  async resolveMirroredFolderPath(
    projectId: number,
    testSuiteId: number,
    baseFolderId: number | null,
    pathSegments: string[],
  ): Promise<{ folder: Folder | null; created: number; reused: number; folderIds: number[] }> {
    let parentId = baseFolderId;
    let currentFolder: Folder | null = null;
    let created = 0;
    let reused = 0;
    const folderIds: number[] = [];

    for (const rawSegment of pathSegments) {
      const segment = rawSegment.trim();
      if (!segment) continue;
      const { folder, created: wasCreated } = await this.findOrCreateFolder(projectId, testSuiteId, parentId, segment);
      currentFolder = folder;
      parentId = folder.id;
      if (!folderIds.includes(folder.id)) {
        folderIds.push(folder.id);
      }
      if (wasCreated) {
        created++;
      } else {
        reused++;
      }
    }

    return { folder: currentFolder, created, reused, folderIds };
  }
}
