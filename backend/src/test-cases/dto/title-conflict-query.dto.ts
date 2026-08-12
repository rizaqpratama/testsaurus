import { IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class TitleConflictQueryDto {
  @IsString()
  title: string;

  /**
   * The test case being renamed, so it doesn't report itself as its own
   * duplicate. Absent when creating.
   */
  @IsOptional()
  @Type(() => Number)
  excludeId?: number;
}
