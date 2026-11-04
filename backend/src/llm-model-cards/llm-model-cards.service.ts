import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmModelCard } from './llm-model-card.entity';
import { LlmPlatformSettings } from './llm-platform-settings.entity';
import { LlmChatModelFactory } from './llm-chat-model.factory';
import { CredentialsCryptoService } from '../platform/public/credentials-crypto.service';
import { LlmProviderModelsService } from './llm-provider-models.service';
import type { LlmProviderId } from './llm-provider';
import { CreateLlmModelCardDto, CreatePersonalLlmModelCardDto } from './dto/create-llm-model-card.dto';
import { UpdateLlmModelCardDto } from './dto/update-llm-model-card.dto';
import { AiChatSession } from '../ai-chat/ai-chat-session.entity';
import { ConfigService } from '@nestjs/config';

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

@Injectable()
export class LlmModelCardsService {
  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    @InjectRepository(LlmPlatformSettings)
    private readonly settingsRepo: Repository<LlmPlatformSettings>,
    private readonly factory: LlmChatModelFactory,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
    private readonly providerModels: LlmProviderModelsService,
  ) {}

  /**
   * Refuses a model id the provider doesn't actually offer. Normally a cache hit,
   * since the caller just loaded the same list into the picker.
   *
   * This makes card writes depend on the provider being reachable — a deliberate
   * trade-off: a provider outage blocks creating a card, but no unverifiable model
   * id can ever be stored.
   */
  private async assertModelAllowed(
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
  private async assertModelStillAllowed(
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

  async getSettings(): Promise<LlmPlatformSettings> {
    let row = await this.settingsRepo.findOne({ where: { id: 1 } });
    if (!row) {
      row = this.settingsRepo.create({ id: 1, defaultSystemModelCardId: null });
      await this.settingsRepo.save(row);
    }
    return row;
  }

  /** True when chat or generation can run: platform default + card works, or `GOOGLE_API_KEY` fallback. */
  async isChatLlmAvailable(): Promise<boolean> {
    try {
      await this.resolveSyntheticSessionDefault();
      return true;
    } catch {
      return !!this.config.get<string>('GOOGLE_API_KEY');
    }
  }

  /** Resolve as if session had no selection — used for graph readiness probe. */
  private async resolveSyntheticSessionDefault(): Promise<ResolvedLlmForChat> {
    const fakeSession = { selectedModelCardId: null } as AiChatSession;
    return this.resolveForChat(fakeSession, 0);
  }

  async listCatalogForPicker(userId: number): Promise<{ defaultSystemModelCardId: number | null; cards: LlmCatalogEntry[] }> {
    const settings = await this.getSettings();
    const system = await this.cardRepo.find({
      where: { kind: 'system', enabled: true },
      order: { displayName: 'ASC' },
    });
    const personal = await this.cardRepo.find({
      where: { kind: 'personal', ownerUserId: userId, enabled: true },
      order: { displayName: 'ASC' },
    });
    const defId = settings.defaultSystemModelCardId;
    const cards: LlmCatalogEntry[] = [
      ...system.map((c) => ({
        id: c.id,
        kind: c.kind as 'system' | 'personal',
        displayName: c.displayName,
        provider: c.provider as LlmProviderId,
        model: c.model,
        enabled: c.enabled,
        supportsChatTools: c.supportsChatTools,
        isDefault: defId === c.id,
      })),
      ...personal.map((c) => ({
        id: c.id,
        kind: c.kind as 'personal',
        displayName: c.displayName,
        provider: c.provider as LlmProviderId,
        model: c.model,
        enabled: c.enabled,
        supportsChatTools: c.supportsChatTools,
        isDefault: false,
      })),
    ];
    return { defaultSystemModelCardId: defId, cards };
  }

  async listAllSystemForAdmin(): Promise<LlmModelCard[]> {
    return this.cardRepo.find({ where: { kind: 'system' }, order: { id: 'ASC' } });
  }

  async listAllSystemForAdminPublic(): Promise<LlmModelCardPublic[]> {
    const rows = await this.listAllSystemForAdmin();
    const settings = await this.getSettings();
    return rows.map((c) => this.toPublic(c, settings.defaultSystemModelCardId === c.id));
  }

  async listPersonalForUser(userId: number): Promise<LlmModelCardPublic[]> {
    const rows = await this.listPersonalCards(userId);
    return rows.map((c) => this.toPublic(c, false));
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
    if (this.config.get<string>('GOOGLE_API_KEY')) {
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
    if (this.config.get<string>('GOOGLE_API_KEY')) {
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

  async createSystemCard(dto: CreateLlmModelCardDto): Promise<LlmModelCardPublic> {
    // No card exists yet, so this lists with the supplied key or the server env key.
    await this.assertModelAllowed(dto.provider, dto.model, { apiKey: dto.secret?.apiKey, userId: 0 });

    let encryptedSecret: string | null = null;
    if (dto.secret?.apiKey) {
      this.crypto.assertReady();
      encryptedSecret = this.crypto.encryptJson({
        apiKey: dto.secret.apiKey,
      });
    }
    const row = this.cardRepo.create({
      kind: 'system',
      ownerUserId: null,
      displayName: dto.displayName,
      provider: dto.provider,
      model: dto.model,
      temperature: dto.temperature ?? null,
      maxOutputTokens: dto.maxOutputTokens ?? null,
      encryptedSecret,
      enabled: dto.enabled ?? true,
      supportsChatTools: dto.supportsChatTools ?? true,
    });
    const saved = await this.cardRepo.save(row);
    const settings = await this.getSettings();
    return this.toPublic(saved, settings.defaultSystemModelCardId === saved.id);
  }

  async updateSystemCard(id: number, dto: UpdateLlmModelCardDto): Promise<LlmModelCardPublic> {
    const card = await this.cardRepo.findOne({ where: { id, kind: 'system' } });
    if (!card) throw new NotFoundException('System model card not found');
    if (dto.enabled === false) {
      const settings = await this.getSettings();
      if (settings.defaultSystemModelCardId === id) {
        throw new BadRequestException('Cannot disable the platform default model; set another default first');
      }
    }
    const { secret, clearCredentials, ...rest } = dto;
    await this.assertModelStillAllowed(card, dto, 0);
    if (clearCredentials === true) {
      card.encryptedSecret = null;
    }
    if (secret?.apiKey) {
      this.crypto.assertReady();
      card.encryptedSecret = this.crypto.encryptJson({
        apiKey: secret.apiKey,
      });
    }
    Object.assign(card, rest);
    const saved = await this.cardRepo.save(card);
    const settings = await this.getSettings();
    return this.toPublic(saved, settings.defaultSystemModelCardId === saved.id);
  }

  async deleteSystemCard(id: number): Promise<void> {
    const settings = await this.getSettings();
    if (settings.defaultSystemModelCardId === id) {
      throw new BadRequestException('Cannot delete the platform default model; change default first');
    }
    const res = await this.cardRepo.delete({ id, kind: 'system' });
    if (!res.affected) throw new NotFoundException('System model card not found');
  }

  async setPlatformDefault(cardId: number): Promise<LlmPlatformSettings> {
    const card = await this.cardRepo.findOne({ where: { id: cardId, kind: 'system' } });
    if (!card) throw new NotFoundException('System model card not found');
    if (!card.enabled) throw new BadRequestException('Cannot set a disabled card as default');
    const settings = await this.getSettings();
    settings.defaultSystemModelCardId = cardId;
    return this.settingsRepo.save(settings);
  }

  async createPersonalCard(userId: number, dto: CreatePersonalLlmModelCardDto): Promise<LlmModelCardPublic> {
    await this.assertModelAllowed(dto.provider, dto.model, { apiKey: dto.secret.apiKey, userId });

    this.crypto.assertReady();
    const encrypted = this.crypto.encryptJson({
      apiKey: dto.secret.apiKey,
    });
    const row = this.cardRepo.create({
      kind: 'personal',
      ownerUserId: userId,
      displayName: dto.displayName,
      provider: dto.provider,
      model: dto.model,
      temperature: dto.temperature ?? null,
      maxOutputTokens: dto.maxOutputTokens ?? null,
      encryptedSecret: encrypted,
      enabled: true,
      supportsChatTools: dto.supportsChatTools ?? true,
    });
    const saved = await this.cardRepo.save(row);
    return this.toPublic(saved, false);
  }

  async updatePersonalCard(id: number, userId: number, dto: UpdateLlmModelCardDto): Promise<LlmModelCardPublic> {
    const card = await this.cardRepo.findOne({ where: { id, kind: 'personal', ownerUserId: userId } });
    if (!card) throw new NotFoundException('Personal model card not found');
    await this.assertModelStillAllowed(card, dto, userId);
    if (dto.secret) {
      this.crypto.assertReady();
      card.encryptedSecret = this.crypto.encryptJson({
        apiKey: dto.secret.apiKey,
      });
    }
    const { secret: _s, clearCredentials: _c, ...rest } = dto;
    Object.assign(card, rest);
    const saved = await this.cardRepo.save(card);
    return this.toPublic(saved, false);
  }

  async deletePersonalCard(id: number, userId: number): Promise<void> {
    const res = await this.cardRepo.delete({ id, kind: 'personal', ownerUserId: userId });
    if (!res.affected) throw new NotFoundException('Personal model card not found');
  }

  async listPersonalCards(userId: number): Promise<LlmModelCard[]> {
    return this.cardRepo.find({ where: { kind: 'personal', ownerUserId: userId }, order: { id: 'DESC' } });
  }
}
