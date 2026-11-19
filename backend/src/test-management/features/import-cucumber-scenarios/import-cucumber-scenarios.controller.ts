import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CucumberImportResult } from '@testsaurus/shared';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CucumberImportBodyDto } from './cucumber-import-body.dto';
import { ImportCucumberScenariosUseCase } from './import-cucumber-scenarios.use-case';

@ApiTags('CucumberImport')
@Controller()
export class ImportCucumberScenariosController {
  constructor(private readonly operation: ImportCucumberScenariosUseCase) {}

  @Post('projects/:projectId/cucumber-import')
  @ApiOperation({ operationId: 'CucumberImportController_importScenarios', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  importScenarios(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: CucumberImportBodyDto,
    @Req() req: { user?: User },
  ): Promise<CucumberImportResult> {
    return this.operation.execute({ testsaurusProjectId: projectId, body, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
