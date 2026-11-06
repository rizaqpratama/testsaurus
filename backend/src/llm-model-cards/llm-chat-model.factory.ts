import { ChatAnthropic } from '@langchain/anthropic';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOpenAI } from '@langchain/openai';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ModelCredentialsFacade } from '../identity/public/model-credentials.facade';
import { LlmModelCard } from '../intelligence/domain/llm-model-card.entity';
import { modelCredentialAccess } from './model-credential-access';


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
  constructor(private readonly credentials: ModelCredentialsFacade) {}

  private fixtureGoogleBaseUrl(apiKey: string): string | undefined {
    return process.env.E2E_LLM_FIXTURE === 'true' && apiKey === 'e2e-fixture-key'
      ? 'http://fake-llm:3904'
      : undefined;
  }

  createChatModel(card: LlmModelCard, actingUserId: number, opts?: ChatModelOptions): BaseChatModel {
    const apiKey = this.credentials.forChat(modelCredentialAccess(card), actingUserId);

    const temperature = card.temperature ?? undefined;
    const maxTokens = card.maxOutputTokens ?? undefined;
    const reasoningEffort = opts?.reasoningEffort;

    return this.createWithApiKey(card, apiKey, temperature, maxTokens, reasoningEffort);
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
          ...(this.fixtureGoogleBaseUrl(apiKey) ? { baseUrl: this.fixtureGoogleBaseUrl(apiKey) } : {}),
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

  hasFallbackGeminiCredential(): boolean { return this.credentials.hasSystemKey('gemini'); }

  /** Used when no platform default card is configured but `GOOGLE_API_KEY` is set (bootstrap). */
  createFallbackGemini(opts?: ChatModelOptions): BaseChatModel {
    const apiKey = this.credentials.systemKey('gemini');
    return new ChatGoogleGenerativeAI({
      model: 'gemini-3.6-flash',
      apiKey,
      ...(this.fixtureGoogleBaseUrl(apiKey) ? { baseUrl: this.fixtureGoogleBaseUrl(apiKey) } : {}),
      ...(opts?.reasoningEffort
        ? { thinkingConfig: { thinkingLevel: opts.reasoningEffort.toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH' } }
        : {}),
    });
  }
}
