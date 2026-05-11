import { IsOptional, IsString } from 'class-validator';

export class ValidateGithubSuiteDto {
  @IsOptional()
  @IsString()
  githubInstallationId?: string;

  @IsOptional()
  @IsString()
  githubRepoOwner?: string;

  @IsOptional()
  @IsString()
  githubRepoName?: string;

  @IsOptional()
  @IsString()
  githubRepoUrl?: string;

  @IsOptional()
  @IsString()
  defaultBranch?: string;

  @IsOptional()
  @IsString()
  workflowFile?: string;
}
