import { ConflictException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import type { AutomationRepairEvidenceBundle, RepairEvidenceSnapshot } from '@testsaurus/shared';
import { REPAIR_TRIAGE_SCHEMA } from '@testsaurus/shared';
import { StorageService } from '../storage/storage.service';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairEvidenceService } from './automation-repair-evidence.service';

export const REPAIR_EVIDENCE_VERSION = 1;
export function repairEvidenceScope(job: AutomationRepairJob, itemIds: number[]): string {
  return createHash('sha256').update(JSON.stringify({ version: REPAIR_EVIDENCE_VERSION, promptVersion: 1, triageSchema: REPAIR_TRIAGE_SCHEMA,
    sourceCommit: job.sourceCommit, repository: [job.repositoryOwner, job.repositoryName],
    executionId: job.executionId, executionCommit: job.executionCommit,
    workflowFile: job.workflowFile, plan: job.jobPlanYaml,
    failures: job.failures.filter(failure => itemIds.includes(failure.itemId)),
  })).digest('hex');
}
export function reusableEvidence(job: AutomationRepairJob, itemIds: number[], snapshot?: RepairEvidenceSnapshot): boolean {
  return snapshot?.version === REPAIR_EVIDENCE_VERSION && snapshot.sourceCommit === job.sourceCommit
    && snapshot.scopeHash === repairEvidenceScope(job, itemIds);
}

/** Immutable objects are uploaded first; a leased transaction publishes the pointer. */
@Injectable()
export class AutomationRepairEvidenceSnapshotService {
  constructor(private readonly dataSource: DataSource, private readonly evidence: AutomationRepairEvidenceService,
    private readonly storage: StorageService) {}

  async collect(job: AutomationRepairJob, batchIndex: number): Promise<{ evidence: AutomationRepairEvidenceBundle; evidenceSha256?: string }> {
    const batch = job.buildState?.batches[batchIndex];
    if (!batch) throw new ConflictException('Unknown evidence batch');
    if (job.buildState?.optimizationVersion !== 1) return { evidence: await this.evidence.collect(job) };
    if (!job.sourceCommit) throw new ConflictException('Pin the baseline before collecting evidence');
    if (batch.evidenceSnapshot) return this.read(job, batch.itemIds, batch.evidenceSnapshot);
    const evidence = await this.evidence.collect(job);
    const bytes = Buffer.from(JSON.stringify(evidence));
    if (bytes.length > 16_000_000) throw new ConflictException('Evidence snapshot exceeds its serialized size limit');
    const snapshot: RepairEvidenceSnapshot = { version: 1, sourceCommit: job.sourceCommit,
      scopeHash: repairEvidenceScope(job, batch.itemIds), sha256: createHash('sha256').update(bytes).digest('hex'),
      key: `repair-evidence/${job.id}/${batchIndex}/${randomUUID()}.json`, createdAt: new Date().toISOString() };
    await this.storage.upload(bytes, snapshot.key, 'application/json');
    let accepted: RepairEvidenceSnapshot;
    try {
      accepted = await this.dataSource.transaction(async manager => {
        const repo = manager.getRepository(AutomationRepairJob);
        const current = await repo.createQueryBuilder('job').setLock('pessimistic_write').where('job.id = :id', { id: job.id }).getOne();
        if (!current || current.status !== 'running' || current.leaseToken !== job.leaseToken
          || !current.leaseExpiresAt || current.leaseExpiresAt <= new Date() || current.archivedToJobId)
          throw new ConflictException('Evidence snapshot lost its worker lease');
        const target = current.buildState?.batches[batchIndex];
        if (!target || !reusableEvidence(current, target.itemIds, snapshot)) throw new ConflictException('Evidence scope changed');
        if (target.evidenceSnapshot) return target.evidenceSnapshot;
        target.evidenceSnapshot = snapshot;
        current.buildState!.revision++;
        await repo.update({ id: current.id }, { buildState: current.buildState });
        return snapshot;
      });
    } catch (error) {
      // A failed COMMIT response may still have published the pointer. Keep the
      // immutable object; storage lifecycle cleanup can collect unreferenced keys.
      throw error;
    }
    if (accepted.key !== snapshot.key) {
      await this.storage.delete(snapshot.key).catch(() => {});
      return this.read(job, batch.itemIds, accepted);
    }
    return { evidence, evidenceSha256: snapshot.sha256 };
  }

  private async read(job: AutomationRepairJob, itemIds: number[], snapshot: RepairEvidenceSnapshot) {
    if (!reusableEvidence(job, itemIds, snapshot)) throw new ConflictException('Saved evidence scope changed; investigation must be renewed');
    const { body } = await this.storage.getObjectStream(snapshot.key);
    const chunks: Buffer[] = []; let size = 0;
    try {
      for await (const chunk of body) {
        const bytes = Buffer.from(chunk); size += bytes.length;
        if (size > 16_000_000) throw new ConflictException('Saved evidence exceeds its limit');
        chunks.push(bytes);
      }
    } finally { body.destroy(); }
    const bytes = Buffer.concat(chunks);
    if (createHash('sha256').update(bytes).digest('hex') !== snapshot.sha256) throw new ConflictException('Saved evidence checksum mismatch');
    return { evidence: JSON.parse(bytes.toString('utf8')) as AutomationRepairEvidenceBundle, evidenceSha256: snapshot.sha256 };
  }
}
