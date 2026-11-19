import { IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';

import { Type } from 'class-transformer';

export class CreateFolderDto {
  /**
   * @example "Authentication Flow"
   */
  @IsString()
  @IsNotEmpty()
  name: string;

  /**
   * @example 5
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  testSuiteId?: number;

  /**
   * @example 42
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  parentId?: number;

  /**
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  position?: number;

  /**
   * @example "Tests validating user login and registration."
   */
  @IsOptional()
  @IsString()
  description?: string;

  /**
   * @example "Given to all tests in this folder that the user is logged out"
   */
  @IsOptional()
  @IsString()
  background?: string;
}
