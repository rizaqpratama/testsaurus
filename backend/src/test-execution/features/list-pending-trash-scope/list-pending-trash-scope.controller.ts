import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListPendingTrashScopeUseCase } from './list-pending-trash-scope.use-case';

class TestCaseIdsDto {
  @IsArray() @ArrayNotEmpty() @IsInt({ each: true }) @Type(() => Number)
  ids: number[];
}

/** Delete, restore and purge all share DELETE_TEST_CASES — no separate purge scope. */
@Controller()
export class ListPendingTrashScopeController {
  constructor(private readonly operation: ListPendingTrashScopeUseCase) {}

  @Post('projects/:projectId/test-cases/trash/pending-scope')
  @ApiOperation({ operationId: 'TestCaseTrashController_pendingScope', summary: undefined })
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  pendingScope(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: TestCaseIdsDto) {
    return this.operation.execute({ projectId, caseIds: dto.ids });
  }
}
