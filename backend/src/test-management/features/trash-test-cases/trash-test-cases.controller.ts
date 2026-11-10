import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteSelectionDto } from '../../domain/trash/trash-selection-request';
import { TrashTestCasesUseCase } from './trash-test-cases.use-case';

class TrashTestCasesDto extends DeleteSelectionDto {
  @IsOptional() @IsString()
  confirm?: string;
}

/** Delete, restore and purge all share DELETE_TEST_CASES — no separate purge scope. */
@Controller()
export class TrashTestCasesController {
  constructor(private readonly operation: TrashTestCasesUseCase) {}

  @Post('projects/:projectId/test-cases/trash')
  @ApiOperation({ operationId: 'TestCaseTrashController_moveToTrash', summary: undefined })
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  moveToTrash(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: TrashTestCasesDto, @Req() req: { user?: User }) {
    return this.operation.execute({
      projectId,
      ids: dto.ids ?? [],
      folderIds: dto.folderIds ?? [],
      confirm: dto.confirm,
      actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null },
    });
  }
}
