import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { TestCaseDeleteImpact } from '@testsaurus/shared';
import { collectDescendantFolderIds } from '../../domain/folder-descendants';
import { Folder } from '../../domain/folder.entity';
import { TestCase } from '../../domain/test-case.entity';
import { TestCaseTrashImpact } from '../../domain/trash/test-case-trash-impact';

/** Cases a folder delete would trash, for the typed-confirmation dialog. */
@Injectable()
export class GetFolderDeleteImpactUseCase {
  constructor(
    @InjectRepository(Folder) private readonly repo: Repository<Folder>,
    @InjectRepository(TestCase) private readonly testCaseRepo: Repository<TestCase>,
    private readonly impact: TestCaseTrashImpact,
  ) {}

  async execute(input: { projectId: number; id: number }): Promise<TestCaseDeleteImpact> {
    const { projectId, id } = input;
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    const subtreeIds = [id, ...(await collectDescendantFolderIds(this.repo, projectId, id))];
    const cases = await this.testCaseRepo.find({ where: { folderId: In(subtreeIds) }, select: ['id'] });
    return this.impact.getImpact(projectId, cases.map((testCase) => testCase.id), []);
  }
}
