import { IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class IngestTestResultDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  tcRefId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  testCaseId?: number;

  @IsOptional()
  @IsString()
  title?: string;

  @IsIn(['passed', 'failed', 'skipped', 'error', 'other'])
  status: 'passed' | 'failed' | 'skipped' | 'error' | 'other';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  durationMs?: number;

  @IsOptional()
  @IsString()
  errorLog?: string;

  @IsOptional()
  @IsString()
  errorStack?: string;
}

export class IngestTestRunResultsDto {
  @Type(() => Number)
  @IsInt()
  runId: number;

  @IsOptional()
  @IsString()
  githubRunId?: string;

  @IsOptional()
  @IsString()
  githubWorkflowUrl?: string;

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
