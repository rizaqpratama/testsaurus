import { IsString, IsOptional, IsUrl, Allow } from 'class-validator';

export class UpdateJiraSettingsDto {
  @IsString()
  @IsOptional()
  jiraToken?: string | null;

  @IsString()
  @IsOptional()
  jiraBaseUrl?: string | null;
}
