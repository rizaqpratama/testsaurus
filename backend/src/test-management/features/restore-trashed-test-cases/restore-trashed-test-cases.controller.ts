import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { IsArray, IsInt, IsOptional, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { RestoreTrashedTestCasesUseCase } from './restore-trashed-test-cases.use-case';

class RestoreTestCasesDto {
  @IsOptional() @IsArray() @IsInt({ each: true }) @Type(() => Number)
  ids?: number[];

  @IsOptional() @IsUUID()
  batchId?: string;
}

/** Delete, restore and purge all share DELETE_TEST_CASES — no separate purge scope. */
@Controller()
export class RestoreTrashedTestCasesController {
  constructor(private readonly operation: RestoreTrashedTestCasesUseCase) {}

  @Post('projects/:projectId/test-cases/trash/restore')
  @ApiOperation({ operationId: 'TestCaseTrashController_restore', summary: undefined })
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  restore(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: RestoreTestCasesDto, @Req() req: { user?: User }) {
    return this.operation.execute({ projectId, target: dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
