import { IsOptional, IsString, IsIn, IsArray, IsBoolean } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class TestCaseQueryDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  projectId?: number;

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
}
