import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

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
  @ApiProperty({ example: 15 })
  @Type(() => Number)
  @IsInt()
  runId: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  githubRunId?: string;

  @ApiPropertyOptional({ description: 'Execution-attempt token from the dispatched Testsaurus job plan.' })
  @IsOptional()
  @IsUUID()
  executionAttemptId?: string;

  @ApiPropertyOptional({ description: 'GitHub run_attempt, distinct from the Testsaurus build number.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  githubRunAttempt?: number;

  @ApiPropertyOptional({ description: 'SHA-256 of the uploaded ZIP; checked against retained source bytes.' })
  @IsOptional()
  @Matches(/^[a-f0-9]{64}$/)
  sourceDigest?: string;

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
