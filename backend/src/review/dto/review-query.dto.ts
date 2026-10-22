import { Type } from 'class-transformer';
import { PickType } from '@nestjs/mapped-types';
import { TestCaseQueryDto } from '../../test-cases/dto/test-case-query.dto';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, IsArray, ArrayMinSize, ArrayMaxSize } from 'class-validator';

export class ReviewQueryDto extends PickType(TestCaseQueryDto, [
  'status', 'priority', 'automationTestCoverage', 'tags', 'metadata',
] as const) {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 100;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}

export class PromoteReviewCasesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids: number[];
}
