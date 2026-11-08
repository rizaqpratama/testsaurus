import { OmitType } from '@nestjs/mapped-types';
import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { LLM_PROVIDERS } from '../../llm-model-cards/llm-provider';

const PROVIDER_LIST = [...LLM_PROVIDERS] as string[];

export class PersonalLlmSecretDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  apiKey: string;

}

export class CreateLlmModelCardDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  displayName: string;

  @IsIn(PROVIDER_LIST)
  provider: (typeof LLM_PROVIDERS)[number];

  /**
   * Validated against the provider's live model list in LlmModelCardsService —
   * not here, because PartialType makes `provider` optional on update and the
   * check needs the stored card's provider.
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  model: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  temperature?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  maxOutputTokens?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  supportsChatTools?: boolean;

  /** Optional: store API key on the card (encrypted). If omitted, server env vars are used. */
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonalLlmSecretDto)
  secret?: PersonalLlmSecretDto;
}

export class CreatePersonalLlmModelCardDto extends OmitType(CreateLlmModelCardDto, ['secret'] as const) {
  @ValidateNested()
  @Type(() => PersonalLlmSecretDto)
  secret: PersonalLlmSecretDto;
}
