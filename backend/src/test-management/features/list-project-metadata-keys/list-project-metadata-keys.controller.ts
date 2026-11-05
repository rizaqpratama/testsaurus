import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListProjectMetadataKeysUseCase } from './list-project-metadata-keys.use-case';

@ApiTags('TestCases')
@Controller()
export class ListProjectMetadataKeysController {
  constructor(private readonly operation: ListProjectMetadataKeysUseCase) {}

  @Get('projects/:projectId/test-cases/metadata-keys')
  @ApiOperation({ operationId: 'TestCasesController_getMetadataKeys', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  getMetadataKeys(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
