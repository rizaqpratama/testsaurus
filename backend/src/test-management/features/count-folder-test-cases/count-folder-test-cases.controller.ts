import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { CountFolderTestCasesUseCase } from './count-folder-test-cases.use-case';

@ApiTags('Folders')
@Controller('projects/:projectId/folders')
export class CountFolderTestCasesController {
  constructor(private readonly operation: CountFolderTestCasesUseCase) {}

  @Get('test-case-counts')
  @ApiOperation({ operationId: 'FoldersController_getTestCaseCounts', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  getTestCaseCounts(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
