import { OmitType } from '@nestjs/mapped-types';
import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { LLM_PROVIDERS, GLM_API_MODES } from '../llm-provider';

const PROVIDER_LIST = [...LLM_PROVIDERS] as string[];
const GLM_MODE_LIST = [...GLM_API_MODES] as string[];

export class PersonalLlmSecretDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  apiKey: string;

  @IsOptional()
  @IsString()
  minimaxGroupId?: string;
}

export class CreateLlmModelCardDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  displayName: string;

  @IsIn(PROVIDER_LIST)
  provider: (typeof LLM_PROVIDERS)[number];

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  model: string;

  @IsOptional()
  @IsString()
  baseUrl?: string;

  @IsOptional()
  @IsIn(GLM_MODE_LIST)
  glmApiMode?: (typeof GLM_API_MODES)[number];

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
