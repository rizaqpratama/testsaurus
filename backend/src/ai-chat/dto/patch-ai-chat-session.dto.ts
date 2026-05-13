import { IsInt, IsOptional, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';

export class PatchAiChatSessionDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Type(() => Number)
  selectedModelCardId?: number | null;
}
