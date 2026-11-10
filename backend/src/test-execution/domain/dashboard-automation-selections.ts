import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../identity/public/identity-audit.facade';
import { AuditActor } from '../../identity/public/audit-record';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../../test-management/public/catalog-review.facade';
import { ProjectAutomationReportingSettings } from './project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from './project-dashboard-automation-test-run.entity';
import { TestRun } from './test-run.entity';

/** The automated runs a project measures for its failure rate, and the serialized writes that change them. */
@Injectable()
export class DashboardAutomationSelections {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ProjectDashboardAutomationTestRun) private readonly selectionRepo: Repository<ProjectDashboardAutomationTestRun>,
    private readonly auditLog: IdentityAuditFacade,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
  ) {}

  async list(projectId: number) {
    const selections = await this.selectionRepo.find({ where: { projectId }, relations: ['testRun'], order: { createdAt: 'ASC' } });
    return selections.filter((selection) => selection.testRun?.executionMode === 'automated').map(({ testRun }) => ({
      id: testRun.id, name: testRun.name, branch: testRun.branch, status: testRun.status,
    }));
  }

  async mutate(
    projectId: number,
    select: (before: number[]) => number[],
    actor: AuditActor,
    touchedIds: number[] = [],
  ) {
    const selected = await this.dataSource.transaction(async (manager) => {
      // Serialize every selection write for a project, including the first write
      // (when there is no settings row yet), and the legacy replacement API.
      const project = await this.catalog.lockProject(projectId, this.scopes.current()!);
      if (!project) throw new NotFoundException('Project not found');
      const repo = manager.getRepository(ProjectDashboardAutomationTestRun);
      const before = (await repo.find({ where: { projectId } })).map((row) => row.testRunId).sort((a, b) => a - b);
      const after = select(before).sort((a, b) => a - b);
      if (after.length > 50) throw new BadRequestException('At most 50 test runs can be measured');
      const validateIds = [...new Set([...after, ...touchedIds])];
      const runs = validateIds.length ? await manager.getRepository(TestRun).find({ where: { id: In(validateIds) } }) : [];
      if (runs.length !== validateIds.length || runs.some((run) => run.projectId !== projectId || run.executionMode !== 'automated')) {
        throw new BadRequestException('Every measured test run must be an automated test run in this project');
      }
      if (before.length === after.length && before.every((id, index) => id === after[index])) return null;
      const removed = before.filter((id) => !after.includes(id));
      const added = after.filter((id) => !before.includes(id));
      if (removed.length) await repo.delete({ projectId, testRunId: In(removed) });
      if (added.length) await repo.save(added.map((testRunId) => repo.create({ projectId, testRunId })));
      await manager.getRepository(ProjectAutomationReportingSettings).upsert(
        { projectId, updatedAt: new Date() },
        ['projectId'],
      );
      return { before, after };
    });
    if (selected) await this.auditLog.log('ProjectAutomationReporting' as any, projectId, projectId, 'updated', actor, { selectedTestRunIds: { old: selected.before, new: selected.after } });
    return this.list(projectId);
  }
}
