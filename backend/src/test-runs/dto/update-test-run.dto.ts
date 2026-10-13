import { IsBoolean, IsString, IsOptional, IsIn, ValidateIf } from 'class-validator';

export class UpdateTestRunDto {
  @ValidateIf((_object, value) => value !== undefined) @IsBoolean()
  repairAgentEnabled?: boolean;
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  description?: string | null;

  @IsIn(['not_started', 'in_progress', 'completed', 'created', 'pending', 'running', 'ingesting', 'partial', 'timed_out', 'failed'])
  @IsOptional()
  status?:
    | 'not_started'
    | 'in_progress'
    | 'completed'
    | 'created'
    | 'pending'
    | 'running'
    | 'ingesting'
    | 'partial'
    | 'timed_out'
    | 'failed';

}
