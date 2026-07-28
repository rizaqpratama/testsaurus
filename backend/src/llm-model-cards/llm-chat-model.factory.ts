import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import { ChatZhipuAI } from '@langchain/community/chat_models/zhipuai';
import { LlmModelCard } from './llm-model-card.entity';
import { CredentialsCryptoService } from './credentials-crypto.service';

export interface PersonalLlmSecret {
  apiKey: string;
}

export type ReasoningEffort = 'low' | 'medium' | 'high';

export interface ChatModelOptions {
  /**
   * How much internal reasoning this call warrants. LangChain exposes no shared
   * abstraction for it, so each provider is mapped separately:
   *   - gemini: `thinkingConfig.thinkingLevel` (3.x rejects a numeric `thinkingBudget`)
   *   - openai: `reasoningEffort`, reasoning-capable models only
   * Anthropic, Ollama and GLM leave extended thinking off unless explicitly enabled,
   * so they already behave as if this were `low` and need no mapping.
   */
  reasoningEffort?: ReasoningEffort;
}

/**
 * OpenAI only accepts `reasoningEffort` on reasoning models; sending it to a chat model
 * like gpt-4o is an API error. Matched by name because the model is free text on the
 * card — this list needs extending as OpenAI ships new reasoning families.
 */
function supportsOpenAiReasoningEffort(model: string): boolean {
  return /^(o\d|gpt-5)/i.test(model.trim());
}

@Injectable()
export class LlmChatModelFactory {
  constructor(
    private readonly config: ConfigService,
    private readonly crypto: CredentialsCryptoService,
  ) {}

  createChatModel(card: LlmModelCard, actingUserId: number, opts?: ChatModelOptions): BaseChatModel {
    if (card.kind === 'personal' && card.ownerUserId !== actingUserId) {
      throw new ForbiddenException('Not your model card');
    }
    if (!card.enabled) {
      throw new BadRequestException('Model card is disabled');
    }

    const temperature = card.temperature ?? undefined;
    const maxTokens = card.maxOutputTokens ?? undefined;
    const reasoningEffort = opts?.reasoningEffort;

    if (card.kind === 'system') {
      if (card.encryptedSecret) {
        const secret = this.crypto.decryptJson(card.encryptedSecret) as unknown as PersonalLlmSecret;
        if (!secret?.apiKey) {
          throw new BadRequestException('Stored model credentials are invalid');
        }
        return this.createWithApiKey(card, secret.apiKey, temperature, maxTokens, reasoningEffort);
      }
      return this.createSystemModel(card, temperature, maxTokens, reasoningEffort);
    }
    if (!card.encryptedSecret) {
      throw new BadRequestException('Personal model card has no credentials');
    }
    const secret = this.crypto.decryptJson(card.encryptedSecret) as unknown as PersonalLlmSecret;
    if (!secret?.apiKey) {
      throw new BadRequestException('Personal model credentials are invalid');
    }
    return this.createWithApiKey(card, secret.apiKey, temperature, maxTokens, reasoningEffort);
  }

  private createSystemModel(
    card: LlmModelCard,
    temperature: number | undefined,
    maxTokens: number | undefined,
    reasoningEffort?: ReasoningEffort,
  ): BaseChatModel {
    switch (card.provider) {
      case 'openai': {
        const apiKey = this.config.get<string>('OPENAI_API_KEY');
        if (!apiKey) throw new BadRequestException('OPENAI_API_KEY not configured');
        return new ChatOpenAI({
          model: card.model,
          apiKey,
          temperature,
          maxTokens,
          ...(reasoningEffort && supportsOpenAiReasoningEffort(card.model)
            ? { reasoningEffort }
            : {}),
          ...(card.baseUrl?.trim() ? { configuration: { baseURL: card.baseUrl.trim() } } : {}),
        });
      }
      case 'gemini': {
        const apiKey = this.config.get<string>('GOOGLE_API_KEY');
        if (!apiKey) throw new BadRequestException('GOOGLE_API_KEY not configured');
        return new ChatGoogleGenerativeAI({
          model: card.model,
          apiKey,
          temperature,
          maxOutputTokens: maxTokens,
          ...(reasoningEffort
            ? { thinkingConfig: { thinkingLevel: reasoningEffort.toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH' } }
            : {}),
          ...(card.baseUrl?.trim() ? { baseUrl: card.baseUrl.trim() } : {}),
        });
      }
      case 'anthropic': {
        const apiKey = this.config.get<string>('ANTHROPIC_API_KEY');
        if (!apiKey) throw new BadRequestException('ANTHROPIC_API_KEY not configured');
        return new ChatAnthropic({
          model: card.model,
          apiKey,
          temperature,
          maxTokens,
          ...(card.baseUrl?.trim() ? { anthropicApiUrl: card.baseUrl.trim() } : {}),
        });
      }
      case 'glm': {
        if (card.glmApiMode === 'zhipu' || (!card.glmApiMode && !card.baseUrl)) {
          const apiKey = this.config.get<string>('ZHIPUAI_API_KEY');
          if (!apiKey) throw new BadRequestException('ZHIPUAI_API_KEY not configured');
          return new ChatZhipuAI({
            model: card.model,
            zhipuAIApiKey: apiKey,
            temperature,
            maxTokens,
          });
        }
        const apiKey = this.config.get<string>('GLM_OPENAI_COMPAT_API_KEY') ?? this.config.get<string>('OPENAI_API_KEY');
        if (!apiKey) throw new BadRequestException('GLM_OPENAI_COMPAT_API_KEY or OPENAI_API_KEY not configured');
        if (!card.baseUrl) throw new BadRequestException('GLM OpenAI-compatible cards require baseUrl');
        return new ChatOpenAI({
          model: card.model,
          apiKey,
          temperature,
          maxTokens,
          configuration: { baseURL: card.baseUrl },
        });
      }
      case 'ollama': {
        const baseUrl =
          card.baseUrl?.trim() ||
          this.config.get<string>('OLLAMA_BASE_URL') ||
          'http://127.0.0.1:11434';
        return new ChatOllama({
          model: card.model,
          baseUrl,
          temperature,
          numCtx: maxTokens,
        });
      }
      default:
        throw new BadRequestException(`Unsupported provider: ${card.provider}`);
    }
  }

  private createWithApiKey(
    card: LlmModelCard,
    apiKey: string,
    temperature: number | undefined,
    maxTokens: number | undefined,
    reasoningEffort?: ReasoningEffort,
  ): BaseChatModel {
    switch (card.provider) {
      case 'openai':
        return new ChatOpenAI({
          model: card.model,
          apiKey,
          temperature,
          maxTokens,
          ...(reasoningEffort && supportsOpenAiReasoningEffort(card.model)
            ? { reasoningEffort }
            : {}),
          ...(card.baseUrl?.trim() ? { configuration: { baseURL: card.baseUrl.trim() } } : {}),
        });
      case 'gemini':
        return new ChatGoogleGenerativeAI({
          model: card.model,
          apiKey,
          temperature,
          maxOutputTokens: maxTokens,
          ...(reasoningEffort
            ? { thinkingConfig: { thinkingLevel: reasoningEffort.toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH' } }
            : {}),
          ...(card.baseUrl?.trim() ? { baseUrl: card.baseUrl.trim() } : {}),
        });
      case 'anthropic':
        return new ChatAnthropic({
          model: card.model,
          apiKey,
          temperature,
          maxTokens,
          ...(card.baseUrl?.trim() ? { anthropicApiUrl: card.baseUrl.trim() } : {}),
        });
      case 'glm': {
        if (card.glmApiMode === 'zhipu' || (!card.glmApiMode && !card.baseUrl)) {
          return new ChatZhipuAI({
            model: card.model,
            zhipuAIApiKey: apiKey,
            temperature,
            maxTokens,
          });
        }
        if (!card.baseUrl) throw new BadRequestException('GLM OpenAI-compatible cards require baseUrl');
        return new ChatOpenAI({
          model: card.model,
          apiKey,
          temperature,
          maxTokens,
          configuration: { baseURL: card.baseUrl },
        });
      }
      case 'ollama': {
        const baseUrl = card.baseUrl?.trim() || 'http://127.0.0.1:11434';
        return new ChatOllama({
          model: card.model,
          baseUrl,
          temperature,
          numCtx: maxTokens,
        });
      }
      default:
        throw new BadRequestException(`Unsupported provider: ${card.provider}`);
    }
  }

  /** Used when no platform default card is configured but `GOOGLE_API_KEY` is set (bootstrap). */
  createFallbackGemini(opts?: ChatModelOptions): BaseChatModel {
    const apiKey = this.config.get<string>('GOOGLE_API_KEY');
    if (!apiKey) throw new BadRequestException('GOOGLE_API_KEY not configured');
    return new ChatGoogleGenerativeAI({
      model: 'gemini-3.6-flash',
      apiKey,
      ...(opts?.reasoningEffort
        ? { thinkingConfig: { thinkingLevel: opts.reasoningEffort.toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH' } }
        : {}),
    });
  }
}
