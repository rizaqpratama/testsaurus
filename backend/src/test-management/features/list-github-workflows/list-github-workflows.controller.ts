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
import { ListGithubWorkflowsUseCase } from './list-github-workflows.use-case';
import { ListWorkflowsDto } from './list-workflows.dto';
@ApiTags('Github')
@Controller('projects/:projectId/github')
export class ListGithubWorkflowsController {
  private readonly logger = new Logger('GithubController');
  constructor(private readonly operation: ListGithubWorkflowsUseCase) { }
  @Get('workflows')
  @ApiOperation({ operationId: 'GithubController_listWorkflows', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  async listWorkflows(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() dto: ListWorkflowsDto,
    @Req() req: { user: User },
  ) {
    const userId = req.user.id;
    const ref = dto.ref?.trim() || undefined;
    const refLabel = ref ?? 'default';
    return logGithubDiscovery(this.logger,
      `listWorkflows: projectId=${projectId} userId=${userId} repoName=${dto.repoName} ref=${refLabel}`,
      'workflow(s)', () => this.operation.execute({ projectId, repoName: dto.repoName, userId, ref }));
  }
}
