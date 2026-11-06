import { Injectable } from '@nestjs/common';
import { AuditActor } from '../../../audit-log/audit-log.service';
import { TestRun } from '../../domain/test-run.entity';
import { GithubBuilds } from '../../domain/github-builds';

@Injectable()
export class SyncGithubBuildUseCase {
  constructor(private readonly githubBuilds: GithubBuilds) {}

  execute(input: { id: number; actor?: AuditActor }): Promise<TestRun> {
    const { id, actor = { id: null, sub: null } } = input;
    return this.githubBuilds.syncGithubBuild(id, actor);
  }
}
