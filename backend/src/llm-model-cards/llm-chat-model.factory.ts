import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { LlmModelCard } from './llm-model-card.entity';
import { CredentialsCryptoService } from '../platform/public/credentials-crypto.service';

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
   * Anthropic leaves extended thinking off unless explicitly enabled, so it already
   * behaves as if this were `low` and needs no mapping.
   */
  reasoningEffort?: ReasoningEffort;
}

/**
 * OpenAI only accepts `reasoningEffort` on reasoning models; sending it to a chat model
 * like gpt-4o is an API error. Matched by name because the card stores whatever id the
 * provider's model list offered — this pattern needs extending as OpenAI ships new
 * reasoning families.
 */
function supportsOpenAiReasoningEffort(model: string): boolean {
  return /^(o\d|gpt-5)/i.test(model.trim());
}

/**
 * `/v1/chat/completions` rejects `reasoning_effort` as soon as function tools are on the
 * request — and every chat card gets tools bound to it (see `chat-graph.ts`). OpenAI's own
 * answer is the Responses API, so a reasoning model we actually want thinking has to be
 * built against that endpoint instead.
 *
 * `zdrEnabled` is LangChain's stateless mode: it sends `store: false` and replays reasoning
 * items inline instead of leaning on `previous_response_id`. Chat completions never
 * persisted anything on OpenAI's side and the Responses API stores by default, so this
 * keeps retention where it already was.
 */
function openAiReasoningParams(
  model: string,
  reasoningEffort: ReasoningEffort | undefined,
):
  | { reasoningEffort: ReasoningEffort; useResponsesApi: true; zdrEnabled: true }
  | Record<string, never> {
  if (!reasoningEffort || !supportsOpenAiReasoningEffort(model)) return {};
  return { reasoningEffort, useResponsesApi: true, zdrEnabled: true };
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
          ...openAiReasoningParams(card.model, reasoningEffort),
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
          ...openAiReasoningParams(card.model, reasoningEffort),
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
        });
      case 'anthropic':
        return new ChatAnthropic({
          model: card.model,
          apiKey,
          temperature,
          maxTokens,
        });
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
