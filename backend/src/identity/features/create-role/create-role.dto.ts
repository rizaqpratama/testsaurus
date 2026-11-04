import { IsString, IsNotEmpty, IsOptional, IsArray, IsEnum } from 'class-validator';
import { Scope } from '../../../common/scopes';

export class CreateRoleDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @IsEnum(Scope, { each: true })
  scopes: Scope[];
}
