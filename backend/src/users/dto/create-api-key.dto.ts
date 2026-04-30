import { IsString, IsArray, IsOptional, IsInt, Min } from 'class-validator';
import { Scope } from '../../common/scopes';

export class CreateApiKeyDto {
  @IsString()
  name: string;

  /** Scopes to grant. Defaults to [WRITE_TEST_CASES, READ_TEST_RUNS] in the service. */
  @IsArray()
  @IsOptional()
  scopes?: Scope[];

  /**
   * Restrict key to these projectIds. null/undefined = all projects.
   * Use an empty array [] to deny all projects (key is effectively unusable until assigned).
   */
  @IsArray()
  @IsOptional()
  projectIds?: number[];

  /** Number of days until expiry. null/undefined = never expires. */
  @IsInt()
  @Min(1)
  @IsOptional()
  expiresInDays?: number;
}
