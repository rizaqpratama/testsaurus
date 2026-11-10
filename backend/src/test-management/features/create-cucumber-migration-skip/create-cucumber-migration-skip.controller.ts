import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateCucumberMigrationSkipUseCase } from './create-cucumber-migration-skip.use-case';
import { CucumberSkipDto } from './cucumber-skip.dto';

@ApiTags('CucumberImport')
@Controller()
export class CreateCucumberMigrationSkipController {
  constructor(private readonly operation: CreateCucumberMigrationSkipUseCase) {}

  @Post('projects/:projectId/cucumber-import/skips')
  @ApiOperation({ operationId: 'CucumberImportController_createSkip', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  createSkip(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: CucumberSkipDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ testsaurusProjectId: projectId, body, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
