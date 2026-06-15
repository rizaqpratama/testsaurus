import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Min, ValidateIf } from 'class-validator';
import { TEST_RUN_STATUSES, type ArchivalNameMode, type ArchivalStatusMode, type TestRunExecutionMode, type TestRunStatus } from '@testsaurus/shared';
import { IsValidRegex } from '../validators/is-valid-regex.validator';

export class CreateTestRunArchivalPolicyDto {
  @IsString()
  name: string;

  @IsString()
  cronExpression: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  olderThanDays: number;

  @IsOptional()
  @IsIn(['in', 'not_in'] satisfies ArchivalStatusMode[])
  statusMode?: ArchivalStatusMode | null;

  @ValidateIf((dto) => dto.statusMode !== null && dto.statusMode !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @IsIn([...TEST_RUN_STATUSES] as TestRunStatus[], { each: true })
  statuses?: TestRunStatus[];

  @IsOptional()
  @IsIn(['matches', 'not_matches'] satisfies ArchivalNameMode[])
  nameMode?: ArchivalNameMode | null;

  @IsOptional()
  @IsString()
  @IsValidRegex()
  namePattern?: string | null;

  @IsOptional()
  @IsIn(['manual', 'automated'] satisfies TestRunExecutionMode[])
  executionMode?: TestRunExecutionMode | null;
}
