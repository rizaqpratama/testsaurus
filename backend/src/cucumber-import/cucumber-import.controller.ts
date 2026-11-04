// TEMPORARY — remove when Cucumber Studio migration is complete.

import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { CucumberImportResult } from '@testsaurus/shared';
import type { IdentityPrincipal as User } from '../identity/public/identity.types';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { CucumberImportService } from './cucumber-import.service';
import { CucumberImportBodyDto } from './dto/cucumber-import-body.dto';
import { CucumberSkipDto } from './dto/cucumber-skip.dto';
import { SyncFolderStructureDto } from './dto/sync-folder-structure.dto';

@Controller()
export class CucumberImportController {
  constructor(private readonly cucumberService: CucumberImportService) {}

  @Get('cucumber-import/projects/:cucumberProjectId/folders')
  @RequireScope(Scope.READ_TEST_CASES, null, { optional: true, projectIdQueryParam: 'testsaurusProjectId' })
  async listFolders(
    @Param('cucumberProjectId') cucumberProjectId: string,
    @Req() req: { user?: User },
    @Query('parentFolderId') parentFolderId?: string,
    @Query('testsaurusProjectId') testsaurusProjectIdRaw?: string,
  ) {
    const testsaurusProjectId = testsaurusProjectIdRaw ? Number(testsaurusProjectIdRaw) : undefined;
    return this.cucumberService.listFolders(cucumberProjectId, parentFolderId, testsaurusProjectId, req.user?.id);
  }

  @Get('cucumber-import/projects/:cucumberProjectId/scenarios')
  @RequireScope(Scope.READ_TEST_CASES, null, { optional: true, projectIdQueryParam: 'testsaurusProjectId' })
  async listScenarios(
    @Param('cucumberProjectId') cucumberProjectId: string,
    @Req() req: { user?: User },
    @Query('folderId') folderId?: string,
    @Query('search') search?: string,
    @Query('testsaurusProjectId') testsaurusProjectIdRaw?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page = 1,
    @Query('perPage', new DefaultValuePipe(50), ParseIntPipe) perPage = 50,
  ) {
    const testsaurusProjectId = testsaurusProjectIdRaw ? Number(testsaurusProjectIdRaw) : undefined;
    return this.cucumberService.listScenarios(cucumberProjectId, {
      folderId,
      page,
      perPage,
      search,
      testsaurusProjectId,
      userId: req.user?.id,
    });
  }

  @Post('projects/:projectId/cucumber-import')
  @RequireScope(Scope.WRITE_TEST_CASES)
  importScenarios(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: CucumberImportBodyDto,
    @Req() req: { user?: User },
  ): Promise<CucumberImportResult> {
    return this.cucumberService.importScenarios(projectId, body, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
  }

  @Post('projects/:projectId/cucumber-import/skips')
  @RequireScope(Scope.WRITE_TEST_CASES)
  createSkip(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: CucumberSkipDto,
    @Req() req: { user?: User },
  ) {
    return this.cucumberService.createSkip(projectId, body, {
      id: req.user?.id ?? null,
      sub: req.user?.auth0Sub ?? null,
    });
  }

  @Post('projects/:projectId/cucumber-import/sync-folders')
  @RequireScope(Scope.WRITE_TEST_CASES)
  syncFolderStructure(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: SyncFolderStructureDto,
    @Req() req: { user?: User },
  ) {
    return this.cucumberService.syncFolderStructure(projectId, body, req.user?.id);
  }

  @Delete('projects/:projectId/cucumber-import/skips/:entityType/:entityId')
  @RequireScope(Scope.WRITE_TEST_CASES)
  removeSkip(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('entityType') entityType: 'folder' | 'scenario',
    @Param('entityId') entityId: string,
    @Query('cucumberProjectId') cucumberProjectId: string,
  ) {
    return this.cucumberService.removeSkip(projectId, {
      cucumberProjectId,
      entityType,
      entityId,
    });
  }
}
