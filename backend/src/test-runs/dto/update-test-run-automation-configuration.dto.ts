import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from 'class-validator';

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
}
