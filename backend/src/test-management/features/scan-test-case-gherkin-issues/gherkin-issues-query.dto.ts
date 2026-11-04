import { PickType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { TestCaseQueryDto } from './test-case-query.dto';

/** Same filter surface as review-anomaly lists (status, tags, metadata, …). */
export class GherkinIssuesQueryDto extends PickType(TestCaseQueryDto, [
  'status',
  'priority',
  'automationTestCoverage',
  'tags',
  'metadata',
] as const) {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 100;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  /** Deep link from test-run blocks: show this case when it has invalid Gherkin. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  testCaseId?: number;
}
