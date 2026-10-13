import { ValidateIf, IsBoolean, IsString, IsNotEmpty, IsOptional, IsArray, IsInt, IsIn, IsObject, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { TestCaseSelectionDto } from './test-case-selection.dto';
import { ExecutionLayoutDto } from './execution-layout.dto';

export class CreateTestRunDto {
  @ValidateIf((_object, value) => value !== undefined) @IsBoolean()
  repairAgentEnabled?: boolean;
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

  /** Explicit Scenario Outline row membership. Omitted outlines include every row. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TestCaseSelectionDto)
  outlineSelections?: TestCaseSelectionDto[];

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  testSuiteId?: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  testSuiteWorkflowId?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => ExecutionLayoutDto)
  executionLayout?: ExecutionLayoutDto | null;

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
