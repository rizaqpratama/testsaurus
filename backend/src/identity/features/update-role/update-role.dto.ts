import { IsString, IsOptional, IsArray, IsEnum } from 'class-validator';
import { Scope } from '../../../common/scopes';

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
