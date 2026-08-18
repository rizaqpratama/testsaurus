import { IsString, IsOptional, IsIn, IsArray, IsInt, Min, ValidateNested, IsBoolean } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class OutlineRowExecutionStatusDto {
  @ApiPropertyOptional({ description: '0-based outline Examples row index', example: 0 })
  @IsInt()
  @Min(0)
  row: number;

  @ApiPropertyOptional({
    description: 'Execution status for this outline row',
    enum: ['not_executed', 'in_progress', 'completed', 'passed', 'failed', 'skipped', 'error', 'other'],
    example: 'passed',
  })
  @IsIn(['not_executed', 'in_progress', 'completed', 'passed', 'failed', 'skipped', 'error', 'other'])
  status: 'not_executed' | 'in_progress' | 'completed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other';

  @ApiPropertyOptional({
    description: 'Sub-scenario title with placeholders substituted from the Examples table (e.g. "feed apple"). Optional — populated by the client when known.',
    example: 'feed apple',
  })
  @IsString()
  @IsOptional()
  name?: string;
}

export class UpdateTestRunItemDto {
  @ApiPropertyOptional({
    description: 'Overall execution status for this test run item. For Scenario Outline test cases, see `outlineExecutionStatuses` and `applyToAllOutlineRows` to control per-row updates. If omitted, the parent status of a Scenario Outline is auto-computed from its sub-scenarios: `in_progress` when some sub-scenarios have moved past `not_executed`, `completed` when all sub-scenarios are executed and have mixed statuses, or the single shared status when all sub-scenarios agree. Rejected with 403 on an automated test run: those results are written by the CI callback.',
    enum: ['not_executed', 'in_progress', 'completed', 'passed', 'failed', 'skipped', 'error', 'other'],
    example: 'failed',
  })
  @IsIn(['not_executed', 'in_progress', 'completed', 'passed', 'failed', 'skipped', 'error', 'other'])
  @IsOptional()
  executionStatus?: 'not_executed' | 'in_progress' | 'completed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other';

  @ApiPropertyOptional({
    description: 'When true and the test case is a Scenario Outline, `executionStatus` is also applied to every Examples row. Set false for per-row / per-step updates so the status only touches the rows that have step entries. Defaults to true when no per-row or per-step payload is present.',
    example: true,
  })
  @IsBoolean()
  @IsOptional()
  applyToAllOutlineRows?: boolean;

  @ApiPropertyOptional({
    description: 'Per-outline-row execution statuses. Use this to update individual Examples rows inside a Scenario Outline without affecting the others.',
    type: [OutlineRowExecutionStatusDto],
    example: [
      { row: 0, status: 'passed' },
      { row: 1, status: 'failed' },
      { row: 2, status: 'skipped' },
    ],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OutlineRowExecutionStatusDto)
  @IsOptional()
  outlineExecutionStatuses?: OutlineRowExecutionStatusDto[];

  @ApiPropertyOptional({
    description: 'Name or email of the person responsible',
    example: 'John Doe',
  })
  @IsString()
  @IsOptional()
  assignedTo?: string;

  @ApiPropertyOptional({
    description: 'Freeform execution notes or failure description',
    example: 'Failed on the login step due to 500 error.',
  })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({
    description: 'Per-step execution statuses. Send as a JSON array of objects with `index` (0-based step position), `status`, and optional `outlineRow`.',
    type: [Object],
    example: [
      { index: 0, status: 'passed' },
      { index: 1, status: 'failed' },
      { index: 2, status: 'skipped', outlineRow: 0 },
    ],
  })
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return value;
    return undefined;
  })
  @IsOptional()
  stepStatuses?: string | Array<{ index: number; status: string; outlineRow?: number }>;
}
