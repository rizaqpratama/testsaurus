import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, In, Not } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { Project } from '../../domain/project.entity';
import { bumpTestCaseGeneration } from '../../domain/test-case-cache';
import { TestCase } from '../../domain/test-case.entity';

@Injectable()
export class SyncTestCaseReferencesUseCase {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly auditLog?: IdentityAuditFacade
  ) {}

  async execute(input: { projectId: number; actor?: AuditActor }) {
    const { projectId, actor = { id: null, sub: null } } = input;
    const result = await this.dataSource.transaction(async (em) => {
      const project = await em.findOne(Project, {
        where: { id: projectId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!project) throw new NotFoundException(`Project #${projectId} not found`);

      const prefix = project.tcPrefix ?? 'TC';
      const testCases = await em.find(TestCase, {
        where: { projectId },
        select: ['id', 'refId'],
        order: { id: 'ASC' },
      });

      // Reserve existing owners before planning any rewrites. Otherwise an
      // old-prefix claimant encountered first can steal an already-synced ref.
      // Sort locally too so duplicate claimants have a stable winner.
      testCases.sort((a, b) => a.id - b.id);
      const targetFor = (tc: { id: number; refId: string | null }) => {
        const suffix = tc.refId?.match(/-(\d+)$/);
        return `${prefix}-${suffix ? Number(suffix[1]) : tc.id}`;
      };
      const targetRefIds = new Set(testCases
        .filter((tc) => tc.refId === targetFor(tc))
        .map((tc) => tc.refId!));
      const planned: { id: number; from: string | null; to: string; num: number }[] = [];
      const conflicts: { id: number; refId: string | null; target: string; reason: string }[] = [];
      let alreadySynced = 0;

      for (const tc of testCases) {
        // Keep the numeric part of the existing refId; fall back to the row id
        // (matches the `TC-${id}` default used at creation time)
        const suffix = tc.refId?.match(/-(\d+)$/);
        const num = suffix ? Number(suffix[1]) : tc.id;
        const target = `${prefix}-${num}`;
        if (tc.refId === target) {
          alreadySynced++;
          targetRefIds.add(target);
          continue;
        }
        if (targetRefIds.has(target)) {
          conflicts.push({ id: tc.id, refId: tc.refId, target, reason: 'duplicate ref number within project' });
          continue;
        }
        targetRefIds.add(target);
        planned.push({ id: tc.id, from: tc.refId, to: target, num });
      }

      // refId is globally unique, so a target may already be taken by another project
      if (planned.length) {
        const external = await em.find(TestCase, {
          where: { refId: In(planned.map((p) => p.to)), projectId: Not(projectId) },
          select: ['refId'],
        });
        if (external.length) {
          const taken = new Set(external.map((tc) => tc.refId));
          for (let i = planned.length - 1; i >= 0; i--) {
            if (taken.has(planned[i].to)) {
              const p = planned[i];
              conflicts.push({ id: p.id, refId: p.from, target: p.to, reason: 'ref id in use by another project' });
              planned.splice(i, 1);
            }
          }
        }
      }

      if (planned.length) {
        // Clear first so intermediate states never violate the unique constraint
        // (e.g. a case taking over a refId another case is about to give up)
        await em.update(TestCase, { id: In(planned.map((p) => p.id)) }, { refId: null });
        for (const p of planned) {
          await em.update(TestCase, { id: p.id }, { refId: p.to });
        }
      }

      // Keep the counter ahead of every synced number so future creates don't collide
      if (project.tcPrefix) {
        const maxNum = Math.max(0, ...testCases.map((tc) => {
          const p = planned.find((pl) => pl.id === tc.id);
          if (p) return p.num;
          const suffix = tc.refId?.match(/-(\d+)$/);
          return suffix ? Number(suffix[1]) : 0;
        }));
        if (maxNum > project.nextRefNumber) {
          project.nextRefNumber = maxNum;
          await em.save(Project, project);
        }
      }

      return {
        projectId,
        refIdPrefix: prefix,
        total: testCases.length,
        updated: planned.length,
        alreadySynced,
        conflicts,
        changes: planned.map(({ id, from, to }) => ({ id, from, to })),
      };
    });

    if (result.updated > 0) {
      await bumpTestCaseGeneration(this.cache, projectId);
      for (const c of result.changes) {
        this.auditLog?.log('TestCase', c.id, projectId, 'updated', actor, {
          changes: { refId: { old: c.from, new: c.to } },
        });
      }
    }

    const { changes: _changes, ...summary } = result;
    return summary;
  }
}
