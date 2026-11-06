import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { normalizeName } from '../../domain/normalize-name';
import { snapshotFolder } from '../../domain/folder-snapshot';
import { Folder } from '../../domain/folder.entity';
import { UpdateFolderDto } from './update-folder.dto';

@Injectable()
export class UpdateFolderUseCase {
  constructor(
    @InjectRepository(Folder) private readonly repo: Repository<Folder>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  async execute(input: { projectId: number; id: number; dto: UpdateFolderDto; actor?: AuditActor }): Promise<Folder> {
    let { projectId, id, dto, actor = { id: null, sub: null } } = input;
    const folder = await this.repo.findOne({ where: { id, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${id} not found`);
    const before = snapshotFolder(folder);
    // Ahead of the diff below, so a rename that only changes surrounding
    // whitespace registers as no change and writes no audit entry.
    if (dto.name !== undefined) {
      dto = { ...dto, name: normalizeName(dto.name, 'Folder name') };
    }
    Object.assign(folder, dto);
    const saved = await this.repo.save(folder);
    await this.cache.del(`tree:${saved.projectId}`);
    if (before.testSuiteId) {
      await this.cache.del(`tree:${saved.projectId}:${before.testSuiteId}`);
    }
    if (saved.testSuiteId && saved.testSuiteId !== before.testSuiteId) {
      await this.cache.del(`tree:${saved.projectId}:${saved.testSuiteId}`);
    }
    const after = snapshotFolder(saved);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('Folder', saved.id, saved.projectId, 'updated', actor, { before, after, changes });
    }
    return saved;
  }
}
