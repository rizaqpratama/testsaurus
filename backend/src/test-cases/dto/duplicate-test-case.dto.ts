import { IsString, IsNotEmpty, IsOptional, IsInt } from 'class-validator';
import { Type } from 'class-transformer';

export class DuplicateTestCaseDto {
  /**
   * Title for the copy. Everything else is taken from the source test case.
   * @example "User logs in with valid credentials (1)"
   */
  @IsString()
  @IsNotEmpty()
  title: string;

  /**
   * Folder to place the copy in. Defaults to the source's own folder. Must
   * belong to the same project as the source.
   * @example 42
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  folderId?: number;
}
