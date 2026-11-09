import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** Latest exclusion decision per automated build, newest build first. */
@Injectable()
export class AutomationBuildExclusions {
  constructor(private readonly db: DataSource) {}

  list(projectId: number, testRunId?: number) {
    return this.db.query(`SELECT * FROM (
      SELECT DISTINCT ON ("executionId") * FROM automation_build_exclusions
      WHERE "projectId"=$1 AND ($2::integer IS NULL OR "testRunId"=$2) ORDER BY "executionId", id DESC
    ) latest ORDER BY "executionIndex" DESC`, [projectId, testRunId ?? null]);
  }
}
