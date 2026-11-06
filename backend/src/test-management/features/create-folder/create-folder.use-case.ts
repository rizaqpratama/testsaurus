import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { normalizeName } from '../../domain/normalize-name';
import { snapshotFolder } from '../../domain/folder-snapshot';
import { Folder } from '../../domain/folder.entity';
import { TestSuite } from '../../domain/test-suite.entity';
import { CreateFolderDto } from './create-folder.dto';

@Injectable()
export class CreateFolderUseCase {
  constructor(
    @InjectRepository(Folder) private readonly repo: Repository<Folder>,
    @InjectRepository(TestSuite) private readonly suiteRepo: Repository<TestSuite>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  async execute(input: { projectId: number; dto: CreateFolderDto; actor?: AuditActor }): Promise<Folder> {
    const { projectId, dto, actor = { id: null, sub: null } } = input;
    // Resolved first so a blank name costs no lookups. The Cucumber import and
    // the AI chat tool already trim before calling in; this covers the HTTP path.
    const name = normalizeName(dto.name, 'Folder name');
    let testSuiteId = dto.testSuiteId;

    // If creating a subfolder without explicit suite, inherit from parent
    if (!testSuiteId && dto.parentId) {
      const parent = await this.repo.findOne({ where: { id: dto.parentId } });
      if (parent) {
        testSuiteId = parent.testSuiteId;
      }
    }

    // Fallback: if still no suite, use the project's default suite
    if (!testSuiteId) {
      const defaultSuite = await this.suiteRepo.findOne({ where: { projectId, isDefault: true } });
      if (defaultSuite) {
        testSuiteId = defaultSuite.id;
      }
    }

    const folder = this.repo.create({
      ...dto,
      name,
      projectId,
      testSuiteId,
      position: dto.position ?? 0,
    });
    const saved = await this.repo.save(folder);
    await this.cache.del(`tree:${projectId}`);
    if (saved.testSuiteId) {
      await this.cache.del(`tree:${projectId}:${saved.testSuiteId}`);
    }
    this.auditLog?.log('Folder', saved.id, saved.projectId, 'created', actor, { after: snapshotFolder(saved) });
    return saved;
  }
}
