import { IsOptional, IsString } from 'class-validator';

export class StartGithubConnectDto {
  @IsOptional()
  @IsString()
  githubRepoOwner?: string;

  @IsOptional()
  @IsString()
  githubRepoName?: string;
}
