import { IsString, IsOptional, IsEmail } from 'class-validator';

export class UpdateConfluenceSettingsDto {
  @IsString()
  @IsOptional()
  confluenceToken?: string | null;

  @IsString()
  @IsOptional()
  confluenceBaseUrl?: string | null;

  @IsEmail()
  @IsOptional()
  confluenceEmail?: string | null;
}
