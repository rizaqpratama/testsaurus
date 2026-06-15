import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';
import { IngestTestResultDto } from './ingest-test-run-results.dto';

export class IngestBambooResultsDto {
  @Type(() => Number)
  @IsInt()
  runId: number;

  @IsOptional()
  @IsString()
  buildNumber?: string;

  @IsOptional()
  @IsString()
  buildResultKey?: string;

  @IsOptional()
  @IsString()
  buildUrl?: string;

  @IsOptional()
  @IsString()
  commitSha?: string;

  @IsOptional()
  @IsString()
  branch?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IngestTestResultDto)
  results?: IngestTestResultDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  unmatchedTitles?: string[];

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  source?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  qaReportsArtifact?: string;
}
