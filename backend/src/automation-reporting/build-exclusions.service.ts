import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../test-management/public/catalog-review.facade';

export class UpdateBuildExclusionDto {
  @IsBoolean() excluded: boolean;
  @IsString() @MinLength(1) @MaxLength(1000) reason: string;
}

@Injectable()
export class BuildExclusionsService {
  constructor(private readonly db: DataSource, private readonly catalog: CatalogReviewFacade, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes) {}

  list(projectId: number, testRunId?: number) {
    return this.db.query(`SELECT * FROM (
      SELECT DISTINCT ON ("executionId") * FROM automation_build_exclusions
      WHERE "projectId"=$1 AND ($2::integer IS NULL OR "testRunId"=$2) ORDER BY "executionId", id DESC
    ) latest ORDER BY "executionIndex" DESC`, [projectId, testRunId ?? null]);
  }

  async update(projectId: number, executionId: number, input: UpdateBuildExclusionDto, actor: { id: number; name?: string; email?: string }) {
    const reason = input.reason.trim();
    if (!reason) throw new BadRequestException('A reason is required');
    return this.db.transaction(async (manager) => {
      // Serialize policy changes with measurement selection changes.
      const project = await this.catalog.lockProject(projectId, this.scopes.current()!);
      if (!project) throw new NotFoundException('Project unavailable');
      const rows = await manager.query(`
        SELECT e.id AS "executionId", e."executionIndex", r.id AS "testRunId", r.name AS "testRunName"
        FROM test_run_executions e JOIN test_runs r ON r.id=e."testRunId"
        WHERE e.id=$1 AND r."projectId"=$2 AND r."executionMode"='automated'
        UNION ALL
        SELECT s."executionId", s."executionIndex", s."testRunId", s."testRunName"
        FROM project_automation_failure_rate_snapshot_sources s
        JOIN project_automation_failure_rate_snapshots p ON p.id=s."snapshotId"
        WHERE s."executionId"=$1 AND p."projectId"=$2
        UNION ALL
        SELECT "executionId", "executionIndex", "testRunId", "testRunName"
        FROM automation_build_exclusions WHERE "executionId"=$1 AND "projectId"=$2
        LIMIT 1`, [executionId, projectId]);
      if (!rows.length) throw new NotFoundException('Automated build unavailable in this project');
      const build = rows[0];
      const [event] = await manager.query(`INSERT INTO automation_build_exclusions
        ("projectId","testRunId","executionId","testRunName","executionIndex",excluded,reason,"actorId","actorName")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [projectId, build.testRunId, executionId, build.testRunName, build.executionIndex, input.excluded, reason, actor.id, actor.name || actor.email || `User #${actor.id}`]);
      await manager.query(`INSERT INTO project_automation_reporting_settings ("projectId","createdAt","updatedAt")
        VALUES ($1,now(),now()) ON CONFLICT ("projectId") DO UPDATE SET "updatedAt"=now()`, [projectId]);
      return event;
    });
  }
}
