import { IsArray, IsInt, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

/** A delete selection: cases and/or whole folders (their subtrees are included). */
export class DeleteSelectionDto {
  @IsOptional() @IsArray() @IsInt({ each: true }) @Type(() => Number)
  ids?: number[];

  @IsOptional() @IsArray() @IsInt({ each: true }) @Type(() => Number)
  folderIds?: number[];
}
