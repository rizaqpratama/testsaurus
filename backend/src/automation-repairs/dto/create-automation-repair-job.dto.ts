import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAutomationRepairJobDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  executionId: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  itemIds: number[];
}
