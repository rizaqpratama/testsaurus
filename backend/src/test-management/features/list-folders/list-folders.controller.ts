import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { ListFoldersUseCase } from './list-folders.use-case';

@ApiTags('Folders')
@Controller('projects/:projectId/folders')
export class ListFoldersController {
  constructor(private readonly operation: ListFoldersUseCase) {}

  @Get()
  @ApiOperation({ operationId: 'FoldersController_findTree', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  findTree(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query('testSuiteId') testSuiteId?: string,
  ) {
    const suiteId = testSuiteId ? parseInt(testSuiteId, 10) : undefined;
    return this.operation.execute({ projectId, testSuiteId: suiteId });
  }
}
