import { IsString, IsOptional, IsIn } from 'class-validator';

export class UpdateTestRunItemDto {
  /**
   * @example "failed"
   */
  @IsIn(['not_executed', 'passed', 'failed', 'skipped', 'error', 'other'])
  @IsOptional()
  executionStatus?: 'not_executed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other';

  /**
   * @example "John Doe"
   */
  @IsString()
  @IsOptional()
  assignedTo?: string;

  /**
   * @example "Failed on the login step due to 500 error."
   */
  @IsString()
  @IsOptional()
  notes?: string;

  /**
   * @example "[{\"index\": 0, \"status\": \"passed\"}, {\"index\": 1, \"status\": \"failed\"}]"
   */
  @IsString()
  @IsOptional()
  stepStatuses?: string;
}
