import { Controller, Delete, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { RemoveCucumberMigrationSkipUseCase } from './remove-cucumber-migration-skip.use-case';

@ApiTags('CucumberImport')
@Controller()
export class RemoveCucumberMigrationSkipController {
  constructor(private readonly operation: RemoveCucumberMigrationSkipUseCase) {}

  @Delete('projects/:projectId/cucumber-import/skips/:entityType/:entityId')
  @ApiOperation({ operationId: 'CucumberImportController_removeSkip', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  removeSkip(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('entityType') entityType: 'folder' | 'scenario',
    @Param('entityId') entityId: string,
    @Query('cucumberProjectId') cucumberProjectId: string,
  ) {
    return this.operation.execute({ testsaurusProjectId: projectId, body: { cucumberProjectId, entityType, entityId } });
  }
}
