import { ArrayNotEmpty, IsArray, IsInt } from 'class-validator';

export class ReorderTestCasesDto {
  /**
   * The folder's complete test-case id list in the desired order. Partial
   * lists are rejected — a missing id would silently corrupt the order.
   * @example [12, 7, 33]
   */
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  orderedIds: number[];
}
