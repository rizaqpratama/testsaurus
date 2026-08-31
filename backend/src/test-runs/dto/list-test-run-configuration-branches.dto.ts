import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class ListTestRunConfigurationBranchesDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  workflowId: number;
}
