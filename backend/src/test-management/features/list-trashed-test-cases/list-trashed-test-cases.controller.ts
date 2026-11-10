import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTrashedTestCasesUseCase } from './list-trashed-test-cases.use-case';

class TrashListQueryDto {
  @IsOptional() @IsString()
  q?: string;

  @IsOptional() @Type(() => Number) @IsInt()
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt()
  limit?: number;
}

/** Delete, restore and purge all share DELETE_TEST_CASES — no separate purge scope. */
@Controller()
export class ListTrashedTestCasesController {
  constructor(private readonly operation: ListTrashedTestCasesUseCase) {}

  @Get('projects/:projectId/test-cases/trash')
  @ApiOperation({ operationId: 'TestCaseTrashController_list', summary: undefined })
  @RequireScope(Scope.DELETE_TEST_CASES)
  list(@Param('projectId', ParseIntPipe) projectId: number, @Query() query: TrashListQueryDto) {
    return this.operation.execute({ projectId, query });
  }
}
