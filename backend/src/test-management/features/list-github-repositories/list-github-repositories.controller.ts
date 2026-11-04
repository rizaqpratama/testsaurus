import {
  Controller,
  Get,
  Logger,
  Param,
  ParseIntPipe,
  Req
} from '@nestjs/common';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListGithubRepositoriesUseCase } from './list-github-repositories.use-case';

@ApiTags('Github')
@Controller('projects/:projectId/github')
export class ListGithubRepositoriesController {
  private readonly logger = new Logger('GithubController');
  constructor(private readonly operation: ListGithubRepositoriesUseCase) { }
  @Get('repos')
  @ApiOperation({ operationId: 'GithubController_listRepos', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  async listRepos(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    const userId = req.user.id;
    this.logger.log(`listRepos: projectId=${projectId} userId=${userId}`);
    try {
      const repos = await this.operation.execute({ projectId, userId });
      this.logger.log(`listRepos: projectId=${projectId} userId=${userId} returned ${repos.length} repo(s)`);
      return repos;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`listRepos: projectId=${projectId} userId=${userId} failed — ${message}`);
      throw err;
    }
  }
}
