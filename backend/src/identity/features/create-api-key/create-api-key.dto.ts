import { IsString, IsArray, IsOptional, IsInt, Min } from 'class-validator';
import { Scope } from '../../public/scopes';

export class CreateApiKeyDto {
  @IsString()
  name: string;

  /** Scopes to grant. Defaults to [WRITE_TEST_CASES, READ_TEST_RUNS] in the service. */
  @IsArray()
  @IsOptional()
  scopes?: Scope[];

  /**
   * Restrict key to these projectIds. For super admins, null/undefined means
   * all projects; for everyone else it is capped to (and defaults to) the
   * caller's own project memberships — a key can never reach further than
   * the user who created it.
   * Use an empty array [] to deny all projects (key is effectively unusable until assigned).
   */
  @IsArray()
  @IsInt({ each: true })
  @IsOptional()
  projectIds?: number[];

  /** Number of days until expiry. null/undefined = never expires. */
  @IsInt()
  @Min(1)
  @IsOptional()
  expiresInDays?: number;
}
