import { IsString, IsNotEmpty, IsOptional, IsArray, IsInt } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTestRunDto {
  /**
   * @example "Pre-release Regression Alpha"
   */
  @IsString()
  @IsNotEmpty()
  name: string;

  /**
   * @example "Execution of all P1 regression cases"
   */
  @IsString()
  @IsOptional()
  description?: string;

  /**
   * @example [10, 11, 15]
   */
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  testCaseIds: number[];
}
