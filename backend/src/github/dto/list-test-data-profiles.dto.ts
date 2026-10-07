import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class ListTestDataProfilesDto {
  @IsString()
  @IsNotEmpty()
  repoName: string;

  @IsString()
  @IsOptional()
  ref?: string;
}
