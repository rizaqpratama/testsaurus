import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { PurgeTrashedTestCasesUseCase } from './purge-trashed-test-cases.use-case';

class TestCaseIdsDto {
  @IsArray() @ArrayNotEmpty() @IsInt({ each: true }) @Type(() => Number)
  ids: number[];
}

/** Delete, restore and purge all share DELETE_TEST_CASES — no separate purge scope. */
@Controller()
export class PurgeTrashedTestCasesController {
  constructor(private readonly operation: PurgeTrashedTestCasesUseCase) {}

  @Post('projects/:projectId/test-cases/trash/purge')
  @ApiOperation({ operationId: 'TestCaseTrashController_purge', summary: undefined })
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  purge(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: TestCaseIdsDto, @Req() req: { user?: User }) {
    return this.operation.execute({ projectId, ids: dto.ids, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
