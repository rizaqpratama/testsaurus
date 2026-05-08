import { IsString, IsNotEmpty, IsOptional, IsInt } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTestSuiteDto {
  /**
   * @example "Mobile App Regression"
   */
  @IsString()
  @IsNotEmpty()
  name: string;

  /**
   * @example "End-to-end regression tests for the mobile application"
   */
  @IsOptional()
  @IsString()
  description?: string;

  /**
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  position?: number;

  @IsOptional()
  @IsString()
  githubInstallationId?: string;

  @IsOptional()
  @IsString()
  githubRepoUrl?: string;

  @IsOptional()
  @IsString()
  githubRepoOwner?: string;

  @IsOptional()
  @IsString()
  githubRepoName?: string;

  @IsOptional()
  @IsString()
  defaultBranch?: string;

  @IsOptional()
  @IsString()
  workflowFile?: string;

  @IsOptional()
  @IsString()
  bambooPlanUrl?: string;

  @IsOptional()
  @IsString()
  bambooBuildUrl?: string;

  @IsOptional()
  @IsString()
  bitbucketUrl?: string;
}
