import { IsInt, IsPositive } from 'class-validator';
import { Type } from 'class-transformer';

export class SetPlatformDefaultDto {
  @IsInt()
  @IsPositive()
  @Type(() => Number)
  defaultSystemModelCardId: number;
}
