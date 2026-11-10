import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class CucumberSkipDto {
  @IsString()
  @MaxLength(255)
  cucumberProjectId: string;

  @IsString()
  @IsIn(['folder', 'scenario'])
  entityType: 'folder' | 'scenario';

  @IsString()
  @MaxLength(255)
  entityId: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
