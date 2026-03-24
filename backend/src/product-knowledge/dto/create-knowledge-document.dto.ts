import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';

export class CreateKnowledgeDocumentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;

  @IsString()
  @IsOptional()
  @MaxLength(200_000)
  content?: string;
}
