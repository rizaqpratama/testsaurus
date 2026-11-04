import {
  TEST_CASE_AUTOMATION_COVERAGES,
  TEST_CASE_PRIORITIES,
  TEST_CASE_STATUSES,
} from '@testsaurus/shared';
import { Transform, Type, plainToInstance } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsOptional, IsString, ValidateNested } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import {
  TEST_CASE_SORT_DIRS,
  TEST_CASE_SORT_FIELDS,
  type TestCaseSortDir,
  type TestCaseSortField,
} from '../../../test-cases/test-case-search.sql';

/**
 * A single `?status=active` arrives as a bare string, not a one-element array.
 * Wrapping it keeps every pre-existing single-valued caller working unchanged
 * now that these filters accept several values.
 */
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

export class TestCaseQueryDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  projectId?: number;

  @IsOptional()
  @IsString()
  tcRef?: string;

  @IsOptional()
  @Type(() => Number)
  folderId?: number;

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
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : undefined))
  @IsBoolean()
  isEmbedded?: boolean;

  @IsOptional()
  @Transform(({ value }) => parseMetadataFilters(value))
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MetadataFilterDto)
  metadata?: MetadataFilterDto[];

  /**
   * Explicit ordering. `sequence` is the drag-and-drop manual order. Absent,
   * the legacy default applies: relevance with `q`, `updatedAt DESC` without.
   * @example "sequence"
   */
  @IsOptional()
  @IsIn(TEST_CASE_SORT_FIELDS)
  sortBy?: TestCaseSortField;

  /**
   * @example "asc"
   */
  @IsOptional()
  @IsIn(TEST_CASE_SORT_DIRS)
  sortDir?: TestCaseSortDir;
}
