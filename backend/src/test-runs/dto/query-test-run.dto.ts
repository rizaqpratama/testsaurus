import { IsOptional, IsString, IsIn, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../common/dto/pagination.dto';

const RUN_STATUSES = [
  'not_started',
  'in_progress',
  'completed',
  'created',
  'pending',
  'running',
  'ingesting',
  'partial',
  'timed_out',
  'failed',
  'stopping',
  'cancelled',
] as const;

export class QueryTestRunDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  testSuiteId?: number;

  @IsOptional()
  @IsIn(RUN_STATUSES)
  status?: string;

  @IsOptional()
  @IsIn(['manual', 'automated'])
  executionMode?: 'manual' | 'automated';

  @IsOptional()
  @IsString()
  branch?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  /** Measured runs are listed on their own, so paging Other cannot hide them. */
  @IsOptional()
  @IsIn(['measured', 'other'])
  membership?: 'measured' | 'other';
}
