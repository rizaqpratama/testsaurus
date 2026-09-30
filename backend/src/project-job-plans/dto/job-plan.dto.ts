import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class JobPlanEnvEntryDto {
  @IsString()
  @IsNotEmpty()
  key: string;

  @IsString()
  value: string;
}

export class JobPlanJobDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  phase: string;

  @IsOptional()
  @IsString()
  queue?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JobPlanEnvEntryDto)
  env: JobPlanEnvEntryDto[];
}

export class JobPlanBranchDto {
  @IsString()
  @IsNotEmpty()
  branchName: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => JobPlanJobDto)
  jobs: JobPlanJobDto[];
}

export class JobPlanDocumentDto {
  @IsString()
  @IsNotEmpty()
  id: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JobPlanEnvEntryDto)
  env: JobPlanEnvEntryDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => JobPlanBranchDto)
  branches: JobPlanBranchDto[];
}

export class CreateProjectJobPlanDto {
  @IsString()
  @IsNotEmpty()
  key: string;

  @ValidateNested()
  @Type(() => JobPlanDocumentDto)
  document: JobPlanDocumentDto;
}

export class UpdateProjectJobPlanDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  key?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => JobPlanDocumentDto)
  document?: JobPlanDocumentDto;
}

export class ImportProjectJobPlanDto {
  @IsString()
  @IsNotEmpty()
  yaml: string;

  @IsOptional()
  @IsString()
  key?: string;
}
