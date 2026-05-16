import { Type } from 'class-transformer';
import { IsString, IsOptional, IsIn, IsInt, IsObject } from 'class-validator';

export class UpdateTestRunDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsIn(['not_started', 'in_progress', 'completed', 'created', 'pending', 'running', 'ingesting', 'partial', 'timed_out', 'failed'])
  @IsOptional()
  status?:
    | 'not_started'
    | 'in_progress'
    | 'completed'
    | 'created'
    | 'pending'
    | 'running'
    | 'ingesting'
    | 'partial'
    | 'timed_out'
    | 'failed';

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  testSuiteId?: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  testSuiteWorkflowId?: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  testSuiteBambooPlanId?: number;

  @IsOptional()
  @IsIn(['manual', 'automated'])
  executionMode?: 'manual' | 'automated';

  @IsOptional()
  @IsIn(['full', 'subset'])
  scope?: 'full' | 'subset';

  @IsOptional()
  @IsObject()
  scopeFilter?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  branch?: string;

  @IsOptional()
  @IsString()
  commit?: string;

  @IsOptional()
  @IsString()
  githubRunId?: string;

  @IsOptional()
  @IsString()
  githubWorkflowUrl?: string;

  @IsOptional()
  @IsString()
  githubCheckRunId?: string;
}
