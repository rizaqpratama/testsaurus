import { IsArray, IsEnum, IsOptional, IsString } from 'class-validator';
import { Scope } from '../../public/scopes';

export class UpdateRoleDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @IsEnum(Scope, { each: true })
  @IsOptional()
  scopes?: Scope[];
}
