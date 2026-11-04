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
import { logGithubDiscovery } from '../../domain/github-discovery-logging';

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
    return logGithubDiscovery(this.logger,
      `listRepos: projectId=${projectId} userId=${userId}`,
      'repo(s)', () => this.operation.execute({ projectId, userId }));
  }
}
