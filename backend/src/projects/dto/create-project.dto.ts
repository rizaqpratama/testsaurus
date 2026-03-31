import { IsString, IsOptional, IsNotEmpty, Matches } from 'class-validator';

export class CreateProjectDto {
  /**
   * @example "Regression Suite"
   */
  @IsString()
  @IsNotEmpty()
  name: string;

  /**
   * @example "regression-suite"
   */
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: 'slug must be lowercase alphanumeric with dashes' })
  slug?: string;

  /**
   * @example "Main repository for integration tests"
   */
  @IsOptional()
  @IsString()
  description?: string;

  /**
   * @example "#FF5733"
   */
  @IsOptional()
  @IsString()
  color?: string;
}
