import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class QueryAutomationDashboardDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([7, 30, 90])
  range?: 7 | 30 | 90;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  testSuiteId?: number;

  @IsOptional()
  @IsString()
  branch?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @IsIn(['health', 'failureRate'])
  sortBy?: 'health' | 'failureRate';
}
