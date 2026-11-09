import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsInt, Min } from 'class-validator';

export class TestCaseSelectionDto {
  @IsInt()
  @Type(() => Number)
  testCaseId: number;

  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Type(() => Number)
  rowIndexes: number[];
}
