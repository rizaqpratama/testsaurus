import { Injectable } from '@nestjs/common';
import { type LlmModelOption, type LlmProviderId } from '../../../llm-model-cards/llm-provider';
import { LlmProviderModelsService, type ResolveKeyOptions } from '../../../llm-model-cards/llm-provider-models.service';

@Injectable()
export class ListLlmProviderModelsUseCase {
  constructor(private readonly providerModels: LlmProviderModelsService) {}

  execute(input: { provider: LlmProviderId; opts: ResolveKeyOptions }): Promise<LlmModelOption[]> {
    const { provider, opts } = input;
    return this.providerModels.listForRequest(provider, opts);
  }
}
