import { ApiHideProperty, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { Type, Transform } from 'class-transformer';

export class IngestTestResultDto {
  @ApiPropertyOptional({
    description: 'Canonical JUnit row identity. Use @REF#IDX for an outline child, for example @POC-3#0. Testsaurus strips @ before matching selected execution items.',
    example: '@POC-3#0',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  tcRefId?: string;

  @ApiPropertyOptional({
    description: 'Fallback test-case id used only when tcRefId is missing, malformed, foreign, or duplicate, and only when it identifies one leaf item.',
    example: 42,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  testCaseId?: number;

  @ApiPropertyOptional({
    description: 'Resolved child title used as a unique-only fallback after tcRefId and testCaseId.',
    example: 'feed apple',
  })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiProperty({
    enum: ['passed', 'failed', 'skipped', 'error', 'other'],
    example: 'passed',
  })
  @IsIn(['passed', 'failed', 'skipped', 'error', 'other'])
  status: 'passed' | 'failed' | 'skipped' | 'error' | 'other';

  @ApiPropertyOptional({ example: 1200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  durationMs?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  errorLog?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  errorStack?: string;
}

export class IngestTestRunResultsDto {
  // Set internally by the authenticated controller, never accepted from payloads.
  @ApiHideProperty() repairActorUserId?: number;
  @ApiPropertyOptional({ description: 'True for the final complete build report (default). Sharded uploads must use false until the final complete report.', default: true })
  @IsOptional() @Transform(({ value }) => value === 'false' ? false : value === 'true' ? true : value) @IsBoolean()
  finalReport?: boolean;

  @ApiProperty({ example: 15 })
  @Type(() => Number)
  @IsInt()
  runId: number;

  @ApiPropertyOptional({ description: 'Explicit execution target belonging to runId. Takes precedence over GitHub-run and current-execution routing.', example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  executionId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  githubRunId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  githubWorkflowUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  commitSha?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  branch?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @ApiPropertyOptional({ type: [IngestTestResultDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IngestTestResultDto)
  results?: IngestTestResultDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  unmatchedTitles?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  source?: string;

  @ApiPropertyOptional({
    description: 'Storage key of a reports zip. Alternative to uploading multipart file=@reports.zip.',
    example: 'reports/github-run.zip',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  qaReportsArtifact?: string;
}
