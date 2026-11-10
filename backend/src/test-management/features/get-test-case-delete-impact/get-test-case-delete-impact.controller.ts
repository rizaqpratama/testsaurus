import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteSelectionDto } from '../../domain/trash/trash-selection-request';
import { GetTestCaseDeleteImpactUseCase } from './get-test-case-delete-impact.use-case';

/** Delete, restore and purge all share DELETE_TEST_CASES — no separate purge scope. */
@Controller()
export class GetTestCaseDeleteImpactController {
  constructor(private readonly operation: GetTestCaseDeleteImpactUseCase) {}

  @Post('projects/:projectId/test-cases/delete-impact')
  @ApiOperation({ operationId: 'TestCaseTrashController_impact', summary: undefined })
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  impact(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: DeleteSelectionDto) {
    return this.operation.execute({ projectId, ids: dto.ids ?? [], folderIds: dto.folderIds ?? [] });
  }
}
