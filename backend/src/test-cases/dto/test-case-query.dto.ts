import { IsOptional, IsString, IsIn, IsArray, IsBoolean, ValidateNested } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class MetadataFilterDto {
  @IsString()
  key: string;

  @IsString()
  value: string;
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

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : undefined))
  @IsBoolean()
  isEmbedded?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MetadataFilterDto)
  metadata?: MetadataFilterDto[];
}
