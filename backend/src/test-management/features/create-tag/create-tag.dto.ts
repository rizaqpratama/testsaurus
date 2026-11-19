import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class CreateTagDto {
  /**
   * @example "P1"
   */
  @IsString()
  @IsNotEmpty()
  name: string;

  /**
   * @example "#ff0000"
   */
  @IsOptional()
  @IsString()
  color?: string;
}
