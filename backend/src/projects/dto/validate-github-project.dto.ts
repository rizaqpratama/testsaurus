import { IsOptional, IsString } from 'class-validator';

export class ValidateGithubProjectDto {
  @IsOptional()
  @IsString()
  githubInstallationId?: string;

  @IsOptional()
  @IsString()
  githubRepoOwner?: string;

  @IsOptional()
  @IsString()
  githubRepoUrl?: string;
}
