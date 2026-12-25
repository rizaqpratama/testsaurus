import { IsString, IsOptional } from 'class-validator';

/**
 * Request body of `POST /users/sync`. Identity (`sub`, email) comes from the
 * verified token only; adding either here would let a caller choose it.
 */
export class SyncUserDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  picture?: string;
}
