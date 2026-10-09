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
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  id?: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  phase: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  phaseId?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JobPlanEnvEntryDto)
  env: JobPlanEnvEntryDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JobAssignmentDto)
  assignments: JobAssignmentDto[];
}

export class ExecutionLayoutPhaseDto {
  @IsString()
  @IsNotEmpty()
  id: string;

  @IsString()
  @IsNotEmpty()
  name: string;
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

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExecutionLayoutPhaseDto)
  phases?: ExecutionLayoutPhaseDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExecutionLayoutJobDto)
  jobs: ExecutionLayoutJobDto[];
}
