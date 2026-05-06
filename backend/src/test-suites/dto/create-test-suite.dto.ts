import { IsString, IsNotEmpty, IsOptional, IsInt } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTestSuiteDto {
  /**
   * @example "Mobile App Regression"
   */
  @IsString()
  @IsNotEmpty()
  name: string;

  /**
   * @example "End-to-end regression tests for the mobile application"
   */
  @IsOptional()
  @IsString()
  description?: string;

  /**
   * @example 1
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  position?: number;
}
