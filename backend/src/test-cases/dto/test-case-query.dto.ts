import { IsOptional, IsString, IsIn, IsArray, IsBoolean, ValidateNested } from 'class-validator';
import { Type, Transform, plainToInstance } from 'class-transformer';
import { PaginationDto } from '../../common/dto/pagination.dto';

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
  @IsIn(['draft', 'active', 'deprecated'])
  status?: string;

  @IsOptional()
  @IsIn(['low', 'medium', 'high', 'critical'])
  priority?: string;

  // A single `?tags=foo` arrives as a bare string, not a one-element array.
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null || Array.isArray(value) ? value : [value],
  )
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
}
