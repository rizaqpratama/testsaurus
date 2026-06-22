import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';
import { GithubService } from './github.service';
import { ListWorkflowsDto } from './dto/list-workflows.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { User } from '../users/user.entity';

@Controller('projects/:projectId/github')
export class GithubController {
  constructor(private readonly service: GithubService) {}

  @Get('repos')
  @RequireScope(Scope.READ_FOLDERS)
  listRepos(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.service.listRepos(projectId, req.user.id);
  }

  @Get('workflows')
  @RequireScope(Scope.READ_FOLDERS)
  listWorkflows(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() dto: ListWorkflowsDto,
    @Req() req: { user: User },
  ) {
    return this.service.listWorkflows(projectId, dto.repoName, req.user.id);
  }
}
