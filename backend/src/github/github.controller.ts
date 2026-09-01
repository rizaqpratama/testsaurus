import {
  Controller,
  Get,
  Logger,
  Param,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';
import { GithubService } from './github.service';
import { ListWorkflowsDto } from './dto/list-workflows.dto';
import { ListBranchesDto } from './dto/list-branches.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { User } from '../users/user.entity';

@Controller('projects/:projectId/github')
export class GithubController {
  private readonly logger = new Logger(GithubController.name);

  constructor(private readonly service: GithubService) {}

  @Get('repos')
  @RequireScope(Scope.READ_FOLDERS)
  async listRepos(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    const userId = req.user.id;
    this.logger.log(`listRepos: projectId=${projectId} userId=${userId}`);
    try {
      const repos = await this.service.listRepos(projectId, userId);
      this.logger.log(`listRepos: projectId=${projectId} userId=${userId} returned ${repos.length} repo(s)`);
      return repos;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`listRepos: projectId=${projectId} userId=${userId} failed — ${message}`);
      throw err;
    }
  }

  @Get('workflows')
  @RequireScope(Scope.READ_FOLDERS)
  async listWorkflows(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() dto: ListWorkflowsDto,
    @Req() req: { user: User },
  ) {
    const userId = req.user.id;
    this.logger.log(`listWorkflows: projectId=${projectId} userId=${userId} repoName=${dto.repoName}`);
    try {
      const workflows = await this.service.listWorkflows(projectId, dto.repoName, userId);
      this.logger.log(
        `listWorkflows: projectId=${projectId} userId=${userId} repoName=${dto.repoName} returned ${workflows.length} workflow(s)`,
      );
      return workflows;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `listWorkflows: projectId=${projectId} userId=${userId} repoName=${dto.repoName} failed — ${message}`,
      );
      throw err;
    }
  }

  @Get('branches')
  @RequireScope(Scope.READ_FOLDERS)
  async listBranches(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() dto: ListBranchesDto,
    @Req() req: { user: User },
  ) {
    const userId = req.user.id;
    this.logger.log(`listBranches: projectId=${projectId} userId=${userId} repoName=${dto.repoName}`);
    try {
      const branches = await this.service.listBranches(projectId, dto.repoName, userId);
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
