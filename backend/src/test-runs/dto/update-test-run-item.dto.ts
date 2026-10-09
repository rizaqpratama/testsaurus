import { IsString, IsOptional, IsIn } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import type { StepStatus } from '@testsaurus/shared';

export class UpdateTestRunItemDto {
  @ApiPropertyOptional({
    description: 'Overall execution status. Updating an outline child recalculates its parent; updating an outline parent applies the status to all existing children.',
    enum: ['not_executed', 'in_progress', 'completed', 'passed', 'failed', 'skipped', 'error', 'other'],
    example: 'failed',
  })
  @IsIn(['not_executed', 'in_progress', 'completed', 'passed', 'failed', 'skipped', 'error', 'other'])
  @IsOptional()
  executionStatus?: 'not_executed' | 'in_progress' | 'completed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other';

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
    description: 'Per-step execution statuses for this normal scenario or resolved outline child.',
    type: [Object],
    example: [
      { index: 0, status: 'passed' },
      { index: 1, status: 'failed' },
      { index: 2, status: 'skipped' },
    ],
  })
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return value;
    return undefined;
  })
  @IsOptional()
  stepStatuses?: string | StepStatus[];
}
