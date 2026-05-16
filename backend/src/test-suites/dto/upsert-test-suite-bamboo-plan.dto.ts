import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpsertTestSuiteBambooPlanDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  planKey: string;

  @IsOptional()
  @IsString()
  planUrl?: string;

  @IsOptional()
  @IsString()
  buildUrl?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
