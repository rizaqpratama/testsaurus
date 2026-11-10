import { PickType } from '@nestjs/mapped-types';
import { TEST_CASE_AUTOMATION_COVERAGES, TEST_CASE_PRIORITIES, TEST_CASE_STATUSES } from '@testsaurus/shared';
import { Transform, Type, plainToInstance } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

const toArray = ({ value }: { value: unknown }) =>
  value === undefined || value === null || Array.isArray(value) ? value : [value];

export class MetadataFilterDto {
  @IsString()
  key: string;

  @IsString()
  value: string;
}

/**
 * Query params arrive as strings, so `metadata` is sent JSON-encoded:
 *
 *   ?metadata=[{"key":"env","value":"prod"}]
 *
 * Also accepts a repeated key (`?metadata={...}&metadata={...}`) and an
 * already-structured array, so non-browser clients aren't forced into one shape.
 * Anything that fails to parse is passed through untouched so `@ValidateNested`
 * rejects it with a 400 rather than the filter being silently dropped.
 */
function parseMetadataFilters(value: unknown): unknown {
  if (value === undefined || value === null) return value;

  const entries = Array.isArray(value) ? value : [value];
  const items = entries.flatMap((entry) => {
    if (typeof entry !== 'string') return [entry];
    try {
      const parsed = JSON.parse(entry);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [entry];
    }
  });

  // A property carrying both @Transform and @Type discards the @Type result in
  // favour of the transform's return value, so hand back real instances or
  // @ValidateNested has no metadata to validate against.
  return plainToInstance(MetadataFilterDto, items);
}

class ReviewCaseFiltersDto {
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsIn(TEST_CASE_STATUSES, { each: true })
  status?: string[];

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsIn(TEST_CASE_PRIORITIES, { each: true })
  priority?: string[];

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsIn(TEST_CASE_AUTOMATION_COVERAGES, { each: true })
  automationTestCoverage?: string[];

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @Transform(({ value }) => parseMetadataFilters(value))
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MetadataFilterDto)
  metadata?: MetadataFilterDto[];
}

export class ReviewQueryDto extends PickType(ReviewCaseFiltersDto, [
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
