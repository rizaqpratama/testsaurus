import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class CreateGenerationProfileDto {
  /**
   * @example "STRICT BDD"
   */
  @IsString()
  @IsNotEmpty()
  name: string;

  /**
   * @example "Enforces strict Given-When-Then rules"
   */
  @IsOptional()
  @IsString()
  description?: string;

  /**
   * @example "You are a QA automation engineer. Generate strictly formatted BDD scenarios."
   */
  @IsString()
  @IsNotEmpty()
  content: string;
}

export class UpdateGenerationProfileDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  content?: string;
}
