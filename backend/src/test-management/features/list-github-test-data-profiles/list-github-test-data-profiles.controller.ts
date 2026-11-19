import {
  Controller,
  Get,
  Logger,
  Param,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';
import { DEFAULT_GITHUB_BRANCH } from '@testsaurus/shared';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { logGithubDiscovery } from '../../domain/github-discovery-logging';

import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListGithubTestDataProfilesUseCase } from './list-github-test-data-profiles.use-case';
import { ListTestDataProfilesDto } from './list-test-data-profiles.dto';
@ApiTags('Github')
@Controller('projects/:projectId/github')
export class ListGithubTestDataProfilesController {
  private readonly logger = new Logger('GithubController');
  constructor(private readonly operation: ListGithubTestDataProfilesUseCase) { }
  @Get('test-data-profiles')
  @ApiOperation({ operationId: 'GithubController_listTestDataProfiles', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  async listTestDataProfiles(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() dto: ListTestDataProfilesDto,
    @Req() req: { user: User },
  ) {
    const userId = req.user.id;
    const ref = dto.ref?.trim() || DEFAULT_GITHUB_BRANCH;
    return logGithubDiscovery(this.logger,
      `listTestDataProfiles: projectId=${projectId} userId=${userId} repoName=${dto.repoName} ref=${ref}`,
      'profile(s)', () => this.operation.execute({ projectId, repoName: dto.repoName, userId, ref }));
  }
}
