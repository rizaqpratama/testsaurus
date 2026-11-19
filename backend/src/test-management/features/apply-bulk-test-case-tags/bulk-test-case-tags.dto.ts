import { ArrayNotEmpty, IsArray, IsIn, IsInt, Min } from 'class-validator';

export const BULK_TAG_MODES = ['replace', 'append', 'remove'] as const;
export type BulkTagMode = (typeof BULK_TAG_MODES)[number];

export class BulkTestCaseTagsDto {
  /**
   * Test cases in this project to update. Duplicates are ignored.
   * @example [12, 7, 33]
   */
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @Min(1, { each: true })
  testCaseIds: number[];

  /**
   * replace sets each case to exactly tagIds (an empty list clears them).
   * append adds tagIds and keeps the rest. remove drops tagIds where present.
   * @example "append"
   */
  @IsIn(BULK_TAG_MODES)
  mode: BulkTagMode;

  /**
   * Tags in this project. Empty is allowed only for replace.
   * @example [4, 9]
   */
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  tagIds: number[];
}
