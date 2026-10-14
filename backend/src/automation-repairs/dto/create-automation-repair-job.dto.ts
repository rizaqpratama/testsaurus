import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Min, IsOptional, IsIn, IsString, MaxLength } from 'class-validator';
import type { AutomationRepairSourceMode } from '@testsaurus/shared';
import { Type } from 'class-transformer';

export class CreateAutomationRepairJobDto {
  @IsOptional() @IsIn(['latest_branch', 'execution_commit']) sourceMode?: AutomationRepairSourceMode;
  @IsOptional() @IsString() @MaxLength(255) baseBranch?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  executionId: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  itemIds: number[];
}
