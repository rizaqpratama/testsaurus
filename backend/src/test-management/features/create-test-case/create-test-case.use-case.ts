import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Folder } from '../../domain/folder.entity';
import { TestCaseCreation } from '../../domain/test-case-creation';
import { TestCase } from '../../domain/test-case.entity';
import { CatalogCaseActor as AuditActor } from '../../public/catalog-cases.types';
import { CreateTestCaseDto } from './create-test-case.dto';

@Injectable()
export class CreateTestCaseUseCase {
  constructor(
    @InjectRepository(Folder) private readonly folderRepo: Repository<Folder>,
    private readonly creation: TestCaseCreation
  ) {}

  async execute(input: { folderId: number; dto: CreateTestCaseDto; actor?: AuditActor }): Promise<TestCase> {
    const { folderId, dto, actor = { id: null, sub: null } } = input;
    const folder = await this.folderRepo.findOne({ where: { id: folderId } });
    if (!folder) throw new NotFoundException(`Folder #${folderId} not found`);
    return this.creation.create(folder.projectId, folderId, false, dto, actor);
  }
}
