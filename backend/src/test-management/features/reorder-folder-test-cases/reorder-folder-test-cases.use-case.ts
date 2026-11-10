import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { Folder } from '../../domain/folder.entity';
import { Project } from '../../domain/project.entity';
import { bumpTestCaseGeneration } from '../../domain/test-case-cache';
import { TestCase } from '../../domain/test-case.entity';

@Injectable()
export class ReorderFolderTestCasesUseCase {
  constructor(
    @InjectRepository(Folder) private readonly folderRepo: Repository<Folder>,
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  /**
   * Rewrites the manual order of a folder from a complete, explicitly ordered
   * id list — the drag-and-drop write path.
   *
   * The list must be the folder's entire membership: a partial list would
   * leave unmentioned cases with stale numbers interleaved through the new
   * order, which reads as silent corruption. The frontend always has the full
   * list, so completeness costs it nothing.
   */
  async execute(input: { folderId: number; orderedIds: number[]; actor?: AuditActor }): Promise<{ reordered: number }> {
    const { folderId, orderedIds, actor = { id: null, sub: null } } = input;
    const folder = await this.folderRepo.findOne({ where: { id: folderId } });
    if (!folder) throw new NotFoundException(`Folder #${folderId} not found`);

    await this.dataSource.transaction(async (em) => {
      // Same lock as create takes via claimNextRef, so a reorder cannot
      // interleave with a concurrent create's MAX+1.
      await em.findOne(Project, {
        where: { id: folder.projectId },
        lock: { mode: 'pessimistic_write' },
      });

      const current = await em.find(TestCase, {
        where: { folderId },
        select: ['id'],
      });
      const currentIds = new Set(current.map((tc) => tc.id));
      const seen = new Set<number>();
      for (const id of orderedIds) {
        if (!currentIds.has(id)) {
          throw new BadRequestException(`Test case #${id} is not in folder #${folderId}`);
        }
        if (seen.has(id)) {
          throw new BadRequestException(`Test case #${id} appears more than once`);
        }
        seen.add(id);
      }
      if (seen.size !== currentIds.size) {
        throw new BadRequestException(
          `Expected all ${currentIds.size} test cases of folder #${folderId}, got ${seen.size}`,
        );
      }

      // One statement; positions are 1-based to match append-on-create.
      await em.query(
        `UPDATE "test_cases" tc
         SET "sequence" = ord.pos
         FROM unnest($1::int[]) WITH ORDINALITY AS ord(id, pos)
         WHERE tc."id" = ord.id`,
        [orderedIds],
      );
    });

    // Reordered lists are cached for 5 minutes otherwise.
    await bumpTestCaseGeneration(this.cache, folder.projectId);
    // One folder-level entry, not N per-case entries — the action is "the
    // folder was rearranged", and sequence is deliberately absent from
    // snapshotTestCase so reorders never flood per-case history.
    this.auditLog?.log('Folder', folder.id, folder.projectId, 'updated', actor, {
      changes: { testCaseOrder: { to: orderedIds } },
    });
    return { reordered: orderedIds.length };
  }
}
