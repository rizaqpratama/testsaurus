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
}
