import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CatalogCaseActor as AuditActor } from '../../public/catalog-cases.types';
import { Folder } from '../../../folders/folder.entity';
import { TestCase } from '../../../test-cases/test-case.entity';
import { NewTestCaseDefinition } from '../../domain/new-test-case';
import { TestCaseCreation } from '../../domain/test-case-creation';
import { loadTestCase } from '../../domain/test-case-record';
import { DuplicateTestCaseDto } from './duplicate-test-case.dto';

@Injectable()
export class DuplicateTestCaseUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    @InjectRepository(Folder) private readonly folderRepo: Repository<Folder>,
    private readonly creation: TestCaseCreation
  ) {}

  /**
   * Copies a test case under a caller-chosen title, into `dto.folderId` when
   * given and into the source's own folder otherwise. Everything except
   * identity (id/refId) travels with the copy; a fresh refId is claimed by the
   * create path.
   */
  async execute(input: { id: number; dto: DuplicateTestCaseDto; actor?: AuditActor }): Promise<TestCase> {
    const { id, dto, actor = { id: null, sub: null } } = input;
    const source = await loadTestCase(this.repo, id);
    if (source.isEmbedded) {
      throw new BadRequestException('Embedded scenarios cannot be duplicated');
    }

    let targetProjectId = source.projectId;
    let targetFolderId = source.folderId;
    if (dto.folderId !== undefined && dto.folderId !== null) {
      const folder = await this.folderRepo.findOne({ where: { id: dto.folderId } });
      if (!folder) throw new NotFoundException(`Folder #${dto.folderId} not found`);
      // refIds are claimed per project, so a copy that hops projects would take
      // a number from a sequence its source never belonged to.
      if (folder.projectId !== source.projectId) {
        throw new BadRequestException('Cannot duplicate a test case into another project');
      }
      targetProjectId = folder.projectId;
      targetFolderId = folder.id;
    }

    const payload: NewTestCaseDefinition = {
      title: dto.title,
      content: source.content,
      description: source.description ?? undefined,
      status: source.status,
      priority: source.priority,
      automationTestCoverage: source.automationTestCoverage,
      metadata: source.metadata?.map((m) => ({ key: m.key, value: m.value })) ?? [],
      tagIds: source.tags?.map((t) => t.id) ?? [],
    };
    return this.creation.create(targetProjectId, targetFolderId, false, payload, actor);
  }
}
