import { IsString, IsNotEmpty, IsOptional, IsArray, IsInt, IsIn, IsObject } from 'class-validator';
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

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  testSuiteId?: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  testSuiteWorkflowId?: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  testSuiteBambooPlanId?: number;

  @IsOptional()
  @IsIn(['manual', 'automated'])
  executionMode?: 'manual' | 'automated';

  @IsOptional()
  @IsIn(['full', 'subset'])
  scope?: 'full' | 'subset';

  @IsOptional()
  @IsObject()
  scopeFilter?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  branch?: string;

  @IsOptional()
  @IsString()
  commit?: string;
}
