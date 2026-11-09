import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateLlmModelCardDto } from './create-llm-model-card.dto';

export class UpdateLlmModelCardDto extends PartialType(CreateLlmModelCardDto) {
  /** System cards only: remove stored credentials and fall back to environment keys. */
  @IsOptional()
  @IsBoolean()
  clearCredentials?: boolean;
}
