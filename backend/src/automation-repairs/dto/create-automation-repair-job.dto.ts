import { ApiHideProperty } from '@nestjs/swagger';
import { IsInt, Min, IsOptional, IsIn, IsString, MaxLength, IsEmpty } from 'class-validator';
import type { AutomationRepairSourceMode } from '@testsaurus/shared';
import { Type } from 'class-transformer';

export class CreateAutomationRepairJobDto {
  @IsOptional() @IsIn(['latest_branch', 'execution_commit']) sourceMode?: AutomationRepairSourceMode;
  @IsOptional() @IsString() @MaxLength(255) baseBranch?: string;
  @Type(() => Number) @IsInt() @Min(1) executionId: number;
  @ApiHideProperty()
  @IsOptional() @IsEmpty({ message: 'Case selection is no longer supported. Investigate the complete build.' }) itemIds?: unknown;
}
