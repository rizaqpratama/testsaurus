import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsBoolean, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ResolveTrashScopeUseCase } from './resolve-trash-scope.use-case';

class ResolveScopeDto {
  @IsArray() @ArrayNotEmpty() @IsInt({ each: true }) @Type(() => Number)
  removalIds: number[];

  @IsBoolean()
  apply: boolean;
}

/** Delete, restore and purge all share DELETE_TEST_CASES — no separate purge scope. */
@Controller()
export class ResolveTrashScopeController {
  constructor(private readonly operation: ResolveTrashScopeUseCase) {}

  @Post('projects/:projectId/test-cases/trash/resolve-scope')
  @ApiOperation({ operationId: 'TestCaseTrashController_resolveScope', summary: undefined })
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  resolveScope(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: ResolveScopeDto, @Req() req: { user?: User }) {
    return this.operation.execute({
      projectId,
      removalIds: dto.removalIds,
      apply: dto.apply,
      actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
    });
  }
}
