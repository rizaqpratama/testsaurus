import { IsString, IsEmail, IsOptional } from 'class-validator';

export class SyncUserDto {
  @IsString()
  sub: string;

  @IsEmail()
  email: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  picture?: string;
}
