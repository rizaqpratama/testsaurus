import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../identity/public/identity-audit.facade';
import { AuditActor } from '../../identity/public/audit-record';
import { StorageService } from '../../platform/public/storage.service';
import { TestRunReportLifecycle } from './test-run-report-lifecycle';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRun } from './test-run.entity';
import { snapshotTestRun } from './test-run-support';
import { TestRunReader } from './test-run-reader';

@Injectable()
export class TestRunRemoval {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
    private readonly storage: StorageService,
    private readonly reader: TestRunReader,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
    @Optional() private readonly testRunReports?: TestRunReportLifecycle,
  ) {}

  /** Deletes a run with its artifacts and reports; audits the removal. */
  async remove(id: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const run = await this.reader.findOne(id);
    const before = snapshotTestRun(run);
    const { id: runId, projectId } = run;
    // Artifacts span every execution of the run, not just the current one.
    const artifacts = await this.artifactRepo
      .createQueryBuilder('artifact')
      .innerJoin('artifact.testRunItem', 'item')
      .where('item.testRunId = :id', { id })
      .getMany();
    for (const artifact of artifacts) {
      await this.storage.delete(artifact.storedName);
    }
    await this.testRunReports?.deleteForTestRun(id);
    await this.runRepo.remove(run);
    this.auditLog?.log('TestRun', runId, projectId, 'deleted', actor, { before });
  }
}
