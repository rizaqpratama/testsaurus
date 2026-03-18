import { IsString, IsOptional, IsIn } from 'class-validator';

export class UpdateTestRunDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsIn(['not_started', 'in_progress', 'completed'])
  @IsOptional()
  status?: 'not_started' | 'in_progress' | 'completed';
}
