import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import { ArrayNotEmpty, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { User } from '../users/user.entity';
import { TestCaseTrashService } from './test-case-trash.service';

class TestCaseIdsDto {
  @IsArray() @ArrayNotEmpty() @IsInt({ each: true }) @Type(() => Number)
  ids: number[];
}

/** A delete selection: cases and/or whole folders (their subtrees are included). */
class DeleteSelectionDto {
  @IsOptional() @IsArray() @IsInt({ each: true }) @Type(() => Number)
  ids?: number[];

  @IsOptional() @IsArray() @IsInt({ each: true }) @Type(() => Number)
  folderIds?: number[];
}

class TrashTestCasesDto extends DeleteSelectionDto {
  @IsOptional() @IsString()
  confirm?: string;
}

class RestoreTestCasesDto {
  @IsOptional() @IsArray() @IsInt({ each: true }) @Type(() => Number)
  ids?: number[];

  @IsOptional() @IsUUID()
  batchId?: string;
}

class ResolveScopeDto {
  @IsArray() @ArrayNotEmpty() @IsInt({ each: true }) @Type(() => Number)
  removalIds: number[];

  @IsBoolean()
  apply: boolean;
}

class TrashListQueryDto {
  @IsOptional() @IsString()
  q?: string;

  @IsOptional() @Type(() => Number) @IsInt()
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt()
  limit?: number;
}

const actorOf = (req: { user?: User }) => ({ id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });

/** Delete, restore and purge all share DELETE_TEST_CASES — no separate purge scope. */
@Controller()
export class TestCaseTrashController {
  constructor(private readonly trash: TestCaseTrashService) {}

  @Post('projects/:projectId/test-cases/delete-impact')
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  impact(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: DeleteSelectionDto) {
    return this.trash.getImpact(projectId, dto.ids ?? [], dto.folderIds ?? []);
  }

  @Post('projects/:projectId/test-cases/trash')
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  moveToTrash(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: TrashTestCasesDto, @Req() req: { user?: User }) {
    return this.trash.trash(projectId, dto.ids ?? [], actorOf(req), dto.confirm, dto.folderIds ?? []);
  }

  @Get('projects/:projectId/test-cases/trash')
  @RequireScope(Scope.DELETE_TEST_CASES)
  list(@Param('projectId', ParseIntPipe) projectId: number, @Query() query: TrashListQueryDto) {
    return this.trash.list(projectId, query);
  }

  @Post('projects/:projectId/test-cases/trash/restore')
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  restore(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: RestoreTestCasesDto, @Req() req: { user?: User }) {
    return this.trash.restore(projectId, dto, actorOf(req));
  }

  @Post('projects/:projectId/test-cases/trash/pending-scope')
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  pendingScope(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: TestCaseIdsDto) {
    return this.trash.pendingScope(projectId, dto.ids);
  }

  @Post('projects/:projectId/test-cases/trash/resolve-scope')
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  resolveScope(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: ResolveScopeDto, @Req() req: { user?: User }) {
    return this.trash.resolveScope(projectId, dto.removalIds, dto.apply, actorOf(req));
  }

  @Post('projects/:projectId/test-cases/trash/purge')
  @HttpCode(HttpStatus.OK)
  @RequireScope(Scope.DELETE_TEST_CASES)
  purge(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: TestCaseIdsDto, @Req() req: { user?: User }) {
    return this.trash.purge(projectId, dto.ids, actorOf(req));
  }
}
