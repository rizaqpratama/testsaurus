import { IsIn, IsInt, IsOptional, IsString, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { LLM_PROVIDERS } from '../../../llm-model-cards/llm-provider';

const PROVIDER_LIST = [...LLM_PROVIDERS] as string[];

/**
 * Body of `POST /ai/llm-model-cards/available-models`. It is a POST rather than a
 * GET precisely because `apiKey` is a secret — a query string would land in
 * access logs, proxy logs, and browser history.
 */
export class ListProviderModelsDto {
  @IsIn(PROVIDER_LIST)
  provider: (typeof LLM_PROVIDERS)[number];

  /** A key the user typed but has not saved yet. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  apiKey?: string;

  /** Reuse the encrypted key stored on this card. Ownership is checked server-side. */
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  modelCardId?: number;
}
