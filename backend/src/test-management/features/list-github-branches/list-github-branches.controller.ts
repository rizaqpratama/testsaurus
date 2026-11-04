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
    this.logger.log(`listBranches: projectId=${projectId} userId=${userId} repoName=${dto.repoName}`);
    try {
      const branches = await this.operation.execute({ projectId, repoName: dto.repoName, userId });
      this.logger.log(
        `listBranches: projectId=${projectId} userId=${userId} repoName=${dto.repoName} returned ${branches.length} branch(es)`,
      );
      return branches;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `listBranches: projectId=${projectId} userId=${userId} repoName=${dto.repoName} failed — ${message}`,
      );
      throw err;
    }
  }
}
