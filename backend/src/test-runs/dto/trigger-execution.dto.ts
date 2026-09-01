import { IsInt, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

/** Optional execution target for rerun/dispatch; defaults to the current execution. */
export class TriggerExecutionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  executionId?: number;
}
