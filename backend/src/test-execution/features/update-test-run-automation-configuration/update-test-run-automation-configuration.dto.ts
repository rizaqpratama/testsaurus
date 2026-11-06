import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { TestCaseSelectionDto } from '../../domain/test-case-selection.dto';
import { ExecutionLayoutDto } from '../../domain/execution-layout.dto';

export class UpdateTestRunAutomationConfigurationDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  expectedVersion: number;

  @IsString()
  @IsNotEmpty()
  name: string;

  @ValidateIf((_object, value) => value !== null)
  @IsString()
  description: string | null;

  @IsInt()
  @Type(() => Number)
  testSuiteWorkflowId: number;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @ValidateNested()
  @Type(() => ExecutionLayoutDto)
  executionLayout?: ExecutionLayoutDto | null;

  @IsString()
  @IsNotEmpty()
  branch: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  commit: string | null;

  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @Type(() => Number)
  testCaseIds: number[];

  /** Explicit Scenario Outline row membership for the untriggered draft execution. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TestCaseSelectionDto)
  outlineSelections?: TestCaseSelectionDto[];
}
