import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class AutomationAssignmentRefDto {
  @IsInt()
  @Type(() => Number)
  testCaseId: number;

  /** Omitted or empty means every Examples row of an outline. */
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Type(() => Number)
  rowIndexes?: number[];
}

export class AddTestRunAutomationAssignmentsDto {
  @IsString()
  @IsNotEmpty()
  jobId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => AutomationAssignmentRefDto)
  refs: AutomationAssignmentRefDto[];

  /** When sent and stale the request is rejected. Omit it to append onto whatever is saved. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  expectedVersion?: number;

  /** Leave cases already on a job where they are instead of moving them to `jobId`. */
  @IsOptional()
  @IsBoolean()
  skipExisting?: boolean;
}
