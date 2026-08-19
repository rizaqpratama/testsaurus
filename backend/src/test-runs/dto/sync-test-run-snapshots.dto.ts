import { IsIn, IsInt, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class SyncTestRunSnapshotsDto {
  @IsIn(['all', 'not_executed_only'])
  mode: 'all' | 'not_executed_only';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  executionId?: number;
}
