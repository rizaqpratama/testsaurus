import { IsString, IsOptional, IsBoolean, IsObject, IsInt, IsIn } from 'class-validator';

export class CreateScheduleDto {
  @IsString()
  name: string;

  @IsString()
  jobType: string;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @IsString()
  cronExpression: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsInt()
  projectId?: number;
}
