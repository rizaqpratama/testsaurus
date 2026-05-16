import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import { ChatMinimax } from '@langchain/community/chat_models/minimax';
import { ChatZhipuAI } from '@langchain/community/chat_models/zhipuai';
import { LlmModelCard } from './llm-model-card.entity';
import { CredentialsCryptoService } from './credentials-crypto.service';

export interface PersonalLlmSecret {
  apiKey: string;
  minimaxGroupId?: string;
}

@Injectable()
export class LlmChatModelFactory {
  constructor(
    private readonly config: ConfigService,
    private readonly crypto: CredentialsCryptoService,
  ) {}

  createChatModel(card: LlmModelCard, actingUserId: number): BaseChatModel {
    if (card.kind === 'personal' && card.ownerUserId !== actingUserId) {
      throw new ForbiddenException('Not your model card');
    }
    if (!card.enabled) {
      throw new BadRequestException('Model card is disabled');
    }

    const temperature = card.temperature ?? undefined;
    const maxTokens = card.maxOutputTokens ?? undefined;

    if (card.kind === 'system') {
      if (card.encryptedSecret) {
        const secret = this.crypto.decryptJson(card.encryptedSecret) as unknown as PersonalLlmSecret;
        if (!secret?.apiKey) {
          throw new BadRequestException('Stored model credentials are invalid');
        }
        return this.createWithApiKey(card, secret.apiKey, secret.minimaxGroupId, temperature, maxTokens);
      }
      return this.createSystemModel(card, temperature, maxTokens);
    }
    if (!card.encryptedSecret) {
      throw new BadRequestException('Personal model card has no credentials');
    }
    const secret = this.crypto.decryptJson(card.encryptedSecret) as unknown as PersonalLlmSecret;
    if (!secret?.apiKey) {
      throw new BadRequestException('Personal model credentials are invalid');
    }
    return this.createWithApiKey(card, secret.apiKey, secret.minimaxGroupId, temperature, maxTokens);
  }

  private createSystemModel(
    card: LlmModelCard,
    temperature: number | undefined,
    maxTokens: number | undefined,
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
      case 'minimax': {
        const apiKey = this.config.get<string>('MINIMAX_API_KEY');
        const groupId = this.config.get<string>('MINIMAX_GROUP_ID');
        if (!apiKey || !groupId) throw new BadRequestException('MINIMAX_API_KEY / MINIMAX_GROUP_ID not configured');
        return new ChatMinimax({
          model: card.model,
          apiKey,
          minimaxGroupId: groupId,
          temperature,
          tokensToGenerate: maxTokens,
          ...(card.baseUrl?.trim()
            ? { configuration: { basePath: card.baseUrl.trim() } }
            : {}),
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
    minimaxGroupId: string | undefined,
    temperature: number | undefined,
    maxTokens: number | undefined,
  ): BaseChatModel {
    switch (card.provider) {
      case 'openai':
        return new ChatOpenAI({
          model: card.model,
          apiKey,
          temperature,
          maxTokens,
          ...(card.baseUrl?.trim() ? { configuration: { baseURL: card.baseUrl.trim() } } : {}),
        });
      case 'gemini':
        return new ChatGoogleGenerativeAI({
          model: card.model,
          apiKey,
          temperature,
          maxOutputTokens: maxTokens,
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
      case 'minimax': {
        const gid = minimaxGroupId?.trim();
        if (!gid) throw new BadRequestException('MiniMax requires minimaxGroupId in stored secret');
        return new ChatMinimax({
          model: card.model,
          apiKey,
          minimaxGroupId: gid,
          temperature,
          tokensToGenerate: maxTokens,
          ...(card.baseUrl?.trim()
            ? { configuration: { basePath: card.baseUrl.trim() } }
            : {}),
        });
      }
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
  createFallbackGemini(): BaseChatModel {
    const apiKey = this.config.get<string>('GOOGLE_API_KEY');
    if (!apiKey) throw new BadRequestException('GOOGLE_API_KEY not configured');
    return new ChatGoogleGenerativeAI({
      model: 'gemini-2.0-flash',
      apiKey,
    });
  }
}
