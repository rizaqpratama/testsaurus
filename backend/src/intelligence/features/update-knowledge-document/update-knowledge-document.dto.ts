import { IsString, IsOptional, MaxLength } from 'class-validator';

export class UpdateKnowledgeDocumentDto {
  @IsString()
  @IsOptional()
  @MaxLength(200)
  name?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;

  /** Only applied for sourceType === 'manual'; triggers re-index. */
  @IsString()
  @IsOptional()
  @MaxLength(200_000)
  content?: string;
}
