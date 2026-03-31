import { IsArray, IsInt, ArrayNotEmpty } from 'class-validator';

export class AddTestRunItemsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  testCaseIds: number[];
}
