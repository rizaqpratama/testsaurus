import { IsString, Matches } from 'class-validator';

export class AddOutlineExecutionItemDto {
  @IsString()
  @Matches(/^\s*[^#\s]+#\d+\s*$/, {
    message: 'rowRef must use REF#IDX with a non-negative integer index',
  })
  rowRef: string;
}
