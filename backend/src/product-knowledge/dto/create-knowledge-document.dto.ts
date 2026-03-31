import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';

export class CreateKnowledgeDocumentDto {
  /**
   * @example "Authentication API Specs"
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  /**
   * @example "Details on how the OAuth2 authentication flow works in this project"
   */
  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;

  /**
   * @example "The system uses JWT tokens for auth..."
   */
  @IsString()
  @IsOptional()
  @MaxLength(200_000)
  content?: string;
}
