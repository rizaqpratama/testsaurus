import { IsOptional, IsString } from 'class-validator';

export class UpdateGithubSettingsDto {
  @IsString()
  @IsOptional()
  githubToken?: string | null;
}
