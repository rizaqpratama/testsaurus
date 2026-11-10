import { IsOptional, IsString, IsIn, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import { TEST_RUN_MEMBERSHIPS, TEST_RUN_STATUSES, type TestRunMembership, type TestRunStatus } from '@testsaurus/shared';
import { PaginationDto } from '../../../platform/public/pagination.dto';

export class QueryTestRunDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  testSuiteId?: number;

  @IsOptional()
  @IsIn(TEST_RUN_STATUSES)
  status?: TestRunStatus;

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
  @IsIn(TEST_RUN_MEMBERSHIPS)
  membership?: TestRunMembership;
}
