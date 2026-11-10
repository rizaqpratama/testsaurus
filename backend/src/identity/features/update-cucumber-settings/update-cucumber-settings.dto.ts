import { IsString, IsOptional } from 'class-validator';

export class UpdateCucumberSettingsDto {
  @IsString()
  @IsOptional()
  cucumberAccessToken?: string | null;

  @IsString()
  @IsOptional()
  cucumberClientId?: string | null;

  @IsString()
  @IsOptional()
  cucumberUid?: string | null;
}
