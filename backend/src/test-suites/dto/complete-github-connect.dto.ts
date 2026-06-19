import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CompleteGithubConnectDto {
  @IsString()
  @IsNotEmpty()
  state: string;

  @IsString()
  @IsNotEmpty()
  installationId: string;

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
