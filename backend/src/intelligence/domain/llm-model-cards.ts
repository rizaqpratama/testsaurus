import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiChatSession } from './ai-chat-session.entity';
import { ModelCredentialsFacade } from '../../identity/public/model-credentials.facade';
import { UpdateLlmModelCardDto } from './update-llm-model-card.dto';
import { LlmModelCard } from './llm-model-card.entity';
import { LlmPlatformSettings } from './llm-platform-settings.entity';
import { LlmProviderModelsService } from '../../llm-model-cards/llm-provider-models.service';
import type { LlmProviderId } from '../../llm-model-cards/llm-provider';

export interface LlmResolutionSnapshot {
  modelCardId: number | null;
  provider: string;
  displayName: string;
}

export interface LlmModelCardPublic {
  id: number;
  kind: 'system' | 'personal';
  displayName: string;
  provider: LlmProviderId;
  model: string;
  temperature: number | null;
  maxOutputTokens: number | null;
  enabled: boolean;
  supportsChatTools: boolean;
  createdAt: Date;
  updatedAt: Date;
  isDefault: boolean;
  hasSecret: boolean;
}

export interface ResolvedLlmForChat {
  snapshot: LlmResolutionSnapshot;
  useFallbackGemini: boolean;
  card: LlmModelCard | null;
}

export interface LlmCatalogEntry {
  id: number;
  kind: 'system' | 'personal';
  displayName: string;
  provider: LlmProviderId;
  model: string;
  enabled: boolean;
  supportsChatTools: boolean;
  isDefault: boolean;
}

@Injectable()
export class LlmModelCards {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    @InjectRepository(LlmPlatformSettings)
    private readonly settingsRepo: Repository<LlmPlatformSettings>,
    private readonly credentials: ModelCredentialsFacade,
    private readonly providerModels: LlmProviderModelsService,
  ) {}

  async getSettings(): Promise<LlmPlatformSettings> {
    let row = await this.settingsRepo.findOne({ where: { id: 1 } });
    if (!row) {
      row = this.settingsRepo.create({ id: 1, defaultSystemModelCardId: null });
      await this.settingsRepo.save(row);
    }
    return row;
  }

  toPublic(card: LlmModelCard, isDefault: boolean): LlmModelCardPublic {
    return {
      id: card.id,
      kind: card.kind,
      displayName: card.displayName,
      provider: card.provider,
      model: card.model,
      temperature: card.temperature,
      maxOutputTokens: card.maxOutputTokens,
      enabled: card.enabled,
      supportsChatTools: card.supportsChatTools,
      createdAt: card.createdAt,
      updatedAt: card.updatedAt,
      isDefault,
      hasSecret: !!card.encryptedSecret,
    };
  }

  async assertUserCanUseCard(cardId: number, userId: number, opts: { forChatTools: boolean }): Promise<LlmModelCard> {
    const card = await this.cardRepo.findOne({ where: { id: cardId } });
    if (!card) throw new NotFoundException('Model card not found');
    if (!card.enabled) throw new BadRequestException('Model card is disabled');
    if (opts.forChatTools && !card.supportsChatTools) {
      throw new BadRequestException('This model does not support chat tools');
    }
    if (card.kind === 'system') return card;
    if (card.ownerUserId !== userId) throw new ForbiddenException('Not your model card');
    return card;
  }

  /**
   * Refuses a model id the provider doesn't actually offer. Normally a cache hit,
   * since the caller just loaded the same list into the picker.
   *
   * This makes card writes depend on the provider being reachable — a deliberate
   * trade-off: a provider outage blocks creating a card, but no unverifiable model
   * id can ever be stored.
   */
  async assertModelAllowed(
    provider: LlmProviderId,
    model: string,
    creds: { apiKey?: string; modelCardId?: number; userId: number },
  ): Promise<void> {
    const models = await this.providerModels.listForRequest(provider, creds);
    if (!models.some((m) => m.id === model)) {
      throw new BadRequestException(`Model "${model}" is not available for provider ${provider}`);
    }
  }

  /**
   * Update-path wrapper. Skips the provider call entirely unless the patch touches
   * `provider` or `model` — otherwise every unrelated PATCH (enable/disable, a key
   * rotation) would hit the provider.
   */
  async assertModelStillAllowed(
    card: LlmModelCard,
    dto: UpdateLlmModelCardDto,
    userId: number,
  ): Promise<void> {
    if (dto.provider === undefined && dto.model === undefined) return;

    const provider = (dto.provider ?? card.provider) as LlmProviderId;
    const model = dto.model ?? card.model;
    // The stored key is only usable when the provider hasn't changed; otherwise
    // fall through to the supplied key or the server env key.
    const modelCardId = provider === card.provider ? card.id : undefined;

    await this.assertModelAllowed(provider, model, {
      apiKey: dto.secret?.apiKey,
      modelCardId,
      userId,
    });
  }

  async resolveForChat(session: AiChatSession, userId: number): Promise<ResolvedLlmForChat> {
    const settings = await this.getSettings();
    const effectiveId = session.selectedModelCardId ?? settings.defaultSystemModelCardId;
    if (effectiveId) {
      const card = await this.assertUserCanUseCard(effectiveId, userId, { forChatTools: true });
      return {
        card,
        useFallbackGemini: false,
        snapshot: {
          modelCardId: card.id,
          provider: card.provider,
          displayName: card.displayName,
        },
      };
    }
    if (this.credentials.hasSystemKey('gemini')) {
      return {
        card: null,
        useFallbackGemini: true,
        snapshot: {
          modelCardId: null,
          provider: 'gemini',
          displayName: 'Gemini (environment default)',
        },
      };
    }
    throw new ServiceUnavailableException('No default LLM model is configured and GOOGLE_API_KEY is not set');
  }

  async resolveForGeneration(userId: number, modelCardId?: number | null): Promise<ResolvedLlmForChat> {
    const settings = await this.getSettings();
    const effectiveId = modelCardId ?? settings.defaultSystemModelCardId;
    if (effectiveId) {
      const card = await this.assertUserCanUseCard(effectiveId, userId, { forChatTools: false });
      return {
        card,
        useFallbackGemini: false,
        snapshot: {
          modelCardId: card.id,
          provider: card.provider,
          displayName: card.displayName,
        },
      };
    }
    if (this.credentials.hasSystemKey('gemini')) {
      return {
        card: null,
        useFallbackGemini: true,
        snapshot: {
          modelCardId: null,
          provider: 'gemini',
          displayName: 'Gemini (environment default)',
        },
      };
    }
    throw new ServiceUnavailableException('No default LLM model is configured and GOOGLE_API_KEY is not set');
  }

  /** True when chat or generation can run: platform default + card works, or `GOOGLE_API_KEY` fallback. */
  async isChatLlmAvailable(): Promise<boolean> {
    try {
      await this.resolveSyntheticSessionDefault();
      return true;
    } catch {
      return !!this.credentials.hasSystemKey('gemini');
    }
  }

  /** Resolve as if session had no selection — used for graph readiness probe. */
  private async resolveSyntheticSessionDefault(): Promise<ResolvedLlmForChat> {
    const fakeSession = { selectedModelCardId: null } as AiChatSession;
    return this.resolveForChat(fakeSession, 0);
  }

  async setSessionModel(sessionId: number, userId: number, selectedModelCardId: number | null): Promise<void> {
    const sessionRepo = this.cardRepo.manager.getRepository(AiChatSession);
    const session = await sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');
    if (selectedModelCardId === null) {
      await sessionRepo.update(sessionId, { selectedModelCardId: null });
      return;
    }
    await this.assertUserCanUseCard(selectedModelCardId, userId, { forChatTools: true });
    await sessionRepo.update(sessionId, { selectedModelCardId: selectedModelCardId });
  }

  async listAllSystemForAdmin(): Promise<LlmModelCard[]> {
    return this.cardRepo.find({ where: { kind: 'system' }, order: { id: 'ASC' } });
  }

  async listPersonalCards(userId: number): Promise<LlmModelCard[]> {
    return this.cardRepo.find({ where: { kind: 'personal', ownerUserId: userId }, order: { id: 'DESC' } });
  }
}
