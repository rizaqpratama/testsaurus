import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class JobAssignmentDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  testCaseId: number;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  rowIndexes?: number[];
}

export class ExecutionLayoutJobDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  phase: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JobPlanEnvEntryDto)
  env: JobPlanEnvEntryDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JobAssignmentDto)
  assignments: JobAssignmentDto[];
}

export class JobPlanEnvEntryDto {
  @IsString()
  @IsNotEmpty()
  key: string;

  @IsString()
  value: string;
}

export class ExecutionLayoutDto {
  @IsString()
  @IsNotEmpty()
  planKey: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JobPlanEnvEntryDto)
  planEnv: JobPlanEnvEntryDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExecutionLayoutJobDto)
  jobs: ExecutionLayoutJobDto[];
}
