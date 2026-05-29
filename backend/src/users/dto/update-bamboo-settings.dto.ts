import { IsOptional, IsString } from 'class-validator';

export class UpdateBambooSettingsDto {
  @IsString()
  @IsOptional()
  bambooToken?: string | null;
}
