// TEMPORARY — remove when Cucumber Studio migration is complete.

import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  Req,
  ParseIntPipe,
  DefaultValuePipe,
  ParseIntPipe as ParseInt,
} from '@nestjs/common';
import { CucumberImportService } from './cucumber-import.service';
import { TestCasesService } from '../test-cases/test-cases.service';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { CucumberImportBodyDto } from './dto/cucumber-import-body.dto';
import type { CucumberImportResult } from '@testsaurus/shared';
import type { User } from '../users/user.entity';

type TestCasePriority = 'low' | 'medium' | 'high' | 'critical';
const VALID_PRIORITIES = new Set<string>(['low', 'medium', 'high', 'critical']);

function normalizePriority(raw: string | null): TestCasePriority {
  if (raw && VALID_PRIORITIES.has(raw.toLowerCase())) {
    return raw.toLowerCase() as TestCasePriority;
  }
  return 'medium';
}

@Controller()
export class CucumberImportController {
  constructor(
    private readonly cucumberService: CucumberImportService,
    private readonly testCasesService: TestCasesService,
  ) {}

  @Get('cucumber-import/projects/:cucumberProjectId/folders')
  async listFolders(
    @Param('cucumberProjectId') cucumberProjectId: string,
    @Query('parentFolderId') parentFolderId?: string,
  ) {
    return this.cucumberService.listFolders(cucumberProjectId, parentFolderId);
  }

  @Get('cucumber-import/projects/:cucumberProjectId/scenarios')
  async listScenarios(
    @Param('cucumberProjectId') cucumberProjectId: string,
    @Query('folderId') folderId?: string,
    @Query('search') search?: string,
    @Query('page', new DefaultValuePipe(1), ParseInt) page = 1,
    @Query('perPage', new DefaultValuePipe(50), ParseInt) perPage = 50,
  ) {
    return this.cucumberService.listScenarios(cucumberProjectId, { folderId, page, perPage, search });
  }

  @Post('projects/:projectId/cucumber-import')
  @RequireScope(Scope.WRITE_TEST_CASES)
  async importScenarios(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: CucumberImportBodyDto,
    @Req() req: { user?: User },
  ): Promise<CucumberImportResult> {
    const actor = { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null };
    const result: CucumberImportResult = { imported: 0, skipped: 0, errors: [] };

    for (const scenario of body.scenarios) {
      try {
        const metadata = [
          { key: 'cucumberStudioId', value: scenario.id },
          { key: 'cucumberStudioProjectId', value: body.cucumberProjectId },
          ...(scenario.folderName
            ? [{ key: 'cucumberStudioFolder', value: scenario.folderName }]
            : []),
          ...scenario.tags.map((t) => ({ key: `cucumber_tag_${t.key}`, value: t.value })),
        ];

        await this.testCasesService.create(
          body.targetFolderId,
          {
            title: scenario.name,
            content: scenario.content,
            status: 'draft',
            priority: normalizePriority(scenario.priority),
            metadata,
          },
          actor,
        );
        result.imported++;
      } catch (err: any) {
        result.errors.push({ scenarioId: scenario.id, message: err?.message ?? 'Unknown error' });
      }
    }

    return result;
  }
}
