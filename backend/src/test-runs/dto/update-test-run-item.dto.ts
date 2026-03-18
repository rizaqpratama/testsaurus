import { IsString, IsOptional, IsIn } from 'class-validator';

export class UpdateTestRunItemDto {
  @IsIn(['not_executed', 'passed', 'failed', 'skipped', 'error', 'other'])
  @IsOptional()
  executionStatus?: 'not_executed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other';

  @IsString()
  @IsOptional()
  assignedTo?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  stepStatuses?: string;
}
