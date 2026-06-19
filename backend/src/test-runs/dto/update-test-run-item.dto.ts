import { IsString, IsOptional, IsIn } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateTestRunItemDto {
  @ApiPropertyOptional({
    description: 'Overall execution status for this test run item',
    enum: ['not_executed', 'passed', 'failed', 'skipped', 'error', 'other'],
    example: 'failed',
  })
  @IsIn(['not_executed', 'passed', 'failed', 'skipped', 'error', 'other'])
  @IsOptional()
  executionStatus?: 'not_executed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other';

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
