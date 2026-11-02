import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class ReportTreeQueryDto {
  @Type(() => Number)
  @IsInt()
  build!: number;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsIn(['passed', 'failed', 'broken', 'skipped', 'unknown'])
  outcome?: string;

  @IsOptional()
  @IsString()
  tag?: string;

  @IsOptional()
  @IsIn(['name', 'outcome', 'duration'])
  sort?: 'name' | 'outcome' | 'duration';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
