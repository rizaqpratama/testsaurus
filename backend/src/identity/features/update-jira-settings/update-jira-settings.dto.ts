import { IsString, IsOptional } from 'class-validator';

export class UpdateJiraSettingsDto {
  @IsString()
  @IsOptional()
  jiraToken?: string | null;
}
