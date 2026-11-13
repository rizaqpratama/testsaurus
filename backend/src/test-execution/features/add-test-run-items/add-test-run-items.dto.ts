import { ArrayMaxSize, IsArray, IsInt, IsOptional, ArrayNotEmpty } from 'class-validator';
import { Type } from 'class-transformer';

export class AddTestRunItemsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  testCaseIds: number[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  executionId?: number;
}
