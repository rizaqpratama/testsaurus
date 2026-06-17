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
  githubRepoUrl?: string;
}
