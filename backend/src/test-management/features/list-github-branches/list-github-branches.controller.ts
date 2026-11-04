import {
  Controller,
  Get,
  Logger,
  Param,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { logGithubDiscovery } from '../../domain/github-discovery-logging';

import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListBranchesDto } from './list-branches.dto';
import { ListGithubBranchesUseCase } from './list-github-branches.use-case';
@ApiTags('Github')
@Controller('projects/:projectId/github')
export class ListGithubBranchesController {
  private readonly logger = new Logger('GithubController');
  constructor(private readonly operation: ListGithubBranchesUseCase) { }
  @Get('branches')
  @ApiOperation({ operationId: 'GithubController_listBranches', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  async listBranches(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() dto: ListBranchesDto,
    @Req() req: { user: User },
  ) {
    const userId = req.user.id;
    return logGithubDiscovery(this.logger,
      `listBranches: projectId=${projectId} userId=${userId} repoName=${dto.repoName}`,
      'branch(es)', () => this.operation.execute({ projectId, repoName: dto.repoName, userId }));
  }
}
