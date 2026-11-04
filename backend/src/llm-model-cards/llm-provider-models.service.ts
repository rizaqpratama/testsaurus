import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmModelCard } from './llm-model-card.entity';
import { CredentialsCryptoService } from '../platform/public/credentials-crypto.service';
import { sanitizeValue } from './llm-error-logging';
import {
  LLM_PROVIDER_ENV_KEYS,
  LLM_PROVIDER_LABELS,
  type LlmModelOption,
  type LlmProviderId,
} from './llm-provider';

export interface ResolveKeyOptions {
  /** A key the caller supplied directly (typed into a form, not yet saved). */
  apiKey?: string | null;
  /** Reuse the encrypted key stored on this card. Ownership is enforced. */
  modelCardId?: number | null;
  /** Acting user, used for the personal-card ownership check. */
  userId: number;
}

const PROVIDER_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * OpenAI's `/v1/models` returns no capability metadata — the whole schema is
 * `{id, object, created, owned_by}` — so non-chat families can only be excluded
 * by name. This is deliberately a denylist rather than an allowlist: a new chat
 * model shows up in the picker the day it ships, at the cost of a new *non-chat*
 * family leaking in until this list is updated.
 */
const OPENAI_NON_CHAT_PREFIXES = [
  'text-embedding',
  'text-moderation',
  'omni-moderation',
  'text-similarity',
  'text-search',
  'tts-',
  'whisper',
  'dall-e',
  'sora',
  'ada',
  'babbage',
  'curie',
  'davinci',
  'code-',
];
const OPENAI_NON_CHAT_SUBSTRINGS = ['-tts', '-transcribe', '-realtime', '-audio', '-image-', '-moderation'];

/**
 * Gemini name backstop. Needed for two independent reasons: newer responses omit
 * `supportedGenerationMethods` entirely, and — verified against the live API — the
 * speech models (`gemini-2.5-flash-preview-tts`) *do* advertise `generateContent`,
 * so the capability check alone would let them into a chat picker.
 */
const GEMINI_NON_CHAT_SUBSTRINGS = ['embedding', 'aqa', 'imagen', 'veo', 'tts'];

interface CacheEntry {
  at: number;
  models: LlmModelOption[];
}

/**
 * Lists the models a provider actually offers, so the model picker never has to
 * ship a hardcoded catalog that goes stale.
 *
 * Endpoints are constants — there is deliberately no per-card base URL, because
 * the whole point of this module's hardening was that a caller-supplied endpoint
 * plus a decrypted API key is a credential-exfiltration primitive.
 *
 * Note this is an authenticated credential oracle: it reveals whether a supplied
 * key is valid. That is acceptable because the caller supplies the key. What must
 * not leak is somebody *else's* stored key, which `resolveApiKey` guards by
 * checking card ownership and by refusing to send a card's key to a provider the
 * card isn't for.
 */
@Injectable()
export class LlmProviderModelsService {
  private readonly logger = new Logger(LlmProviderModelsService.name);
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    @InjectRepository(LlmModelCard)
    private readonly cardRepo: Repository<LlmModelCard>,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
  ) {}

  async listForRequest(
    provider: LlmProviderId,
    opts: ResolveKeyOptions,
  ): Promise<LlmModelOption[]> {
    const apiKey = await this.resolveApiKey(provider, opts);
    return this.list(provider, apiKey);
  }

  /**
   * Typed key → the card's stored key → the server env key. Throws when none of
   * the three is available, rather than silently listing with the wrong account.
   */
  async resolveApiKey(provider: LlmProviderId, opts: ResolveKeyOptions): Promise<string> {
    const typed = opts.apiKey?.trim();
    if (typed) return typed;

    if (opts.modelCardId) {
      const fromCard = await this.apiKeyFromCard(provider, opts.modelCardId, opts.userId);
      if (fromCard) return fromCard;
    }

    const envKey = this.config.get<string>(LLM_PROVIDER_ENV_KEYS[provider])?.trim();
    if (envKey) return envKey;

    throw new BadRequestException(
      `No credentials available to list ${LLM_PROVIDER_LABELS[provider]} models. Enter an API key, or configure ${LLM_PROVIDER_ENV_KEYS[provider]} on the server.`,
    );
  }

  private async apiKeyFromCard(
    provider: LlmProviderId,
    cardId: number,
    userId: number,
  ): Promise<string | null> {
    const card = await this.cardRepo.findOne({ where: { id: cardId } });
    if (!card) throw new NotFoundException('Model card not found');
    if (card.kind === 'personal' && card.ownerUserId !== userId) {
      throw new ForbiddenException('Not your model card');
    }
    // Without this, passing a card id for one provider while asking for another
    // would ship that card's key to the wrong vendor.
    if (card.provider !== provider) {
      throw new BadRequestException(`Model card ${cardId} is not a ${provider} card`);
    }
    if (!card.encryptedSecret) return null;

    const secret = this.crypto.decryptJson(card.encryptedSecret) as unknown as { apiKey?: string };
    return secret?.apiKey?.trim() || null;
  }

  async list(provider: LlmProviderId, apiKey: string): Promise<LlmModelOption[]> {
    const cacheKey = `${provider}:${createHash('sha256').update(apiKey).digest('hex').slice(0, 16)}`;
    const hit = this.cache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.models;

    const models = await this.fetchModels(provider, apiKey);
    this.cache.set(cacheKey, { at: Date.now(), models });
    return models;
  }

  /** Drops the cached list for a key, so a save-time check can force a refresh. */
  invalidate(provider: LlmProviderId, apiKey: string): void {
    this.cache.delete(`${provider}:${createHash('sha256').update(apiKey).digest('hex').slice(0, 16)}`);
  }

  private async fetchModels(provider: LlmProviderId, apiKey: string): Promise<LlmModelOption[]> {
    switch (provider) {
      case 'openai':
        return this.fetchOpenAi(apiKey);
      case 'anthropic':
        return this.fetchAnthropic(apiKey);
      case 'gemini':
        return this.fetchGemini(apiKey);
      default:
        throw new BadRequestException(`Unsupported provider: ${String(provider)}`);
    }
  }

  private async fetchOpenAi(apiKey: string): Promise<LlmModelOption[]> {
    const body = await this.getJson(
      'openai',
      'https://api.openai.com/v1/models',
      { Authorization: `Bearer ${apiKey}` },
      apiKey,
    );

    const raw = Array.isArray((body as { data?: unknown }).data)
      ? ((body as { data: unknown[] }).data as { id?: unknown; created?: unknown }[])
      : [];

    return dedupe(
      raw
        .filter((m) => typeof m.id === 'string' && isOpenAiChatModel(m.id))
        // `created` is the only ordering signal OpenAI gives us; newest first.
        .sort((a, b) => numberOr(b.created, 0) - numberOr(a.created, 0))
        .map((m) => ({ id: m.id as string, label: m.id as string })),
    );
  }

  private async fetchAnthropic(apiKey: string): Promise<LlmModelOption[]> {
    const headers = { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' };
    const out: LlmModelOption[] = [];
    let afterId: string | undefined;

    // `/v1/models` is chat-only, so there is nothing to filter — just page through.
    for (let page = 0; page < 10; page++) {
      const url = new URL('https://api.anthropic.com/v1/models');
      url.searchParams.set('limit', '100');
      if (afterId) url.searchParams.set('after_id', afterId);

      const body = (await this.getJson('anthropic', url.toString(), headers, apiKey)) as {
        data?: { id?: unknown; display_name?: unknown }[];
        has_more?: unknown;
        last_id?: unknown;
      };

      for (const m of body.data ?? []) {
        if (typeof m.id !== 'string') continue;
        out.push({
          id: m.id,
          label: typeof m.display_name === 'string' ? m.display_name : m.id,
        });
      }

      if (body.has_more !== true || typeof body.last_id !== 'string') break;
      afterId = body.last_id;
    }

    return dedupe(out);
  }

  private async fetchGemini(apiKey: string): Promise<LlmModelOption[]> {
    // The key rides in a header rather than `?key=` so it never lands in an
    // access log or a proxy log alongside the URL.
    const headers = { 'x-goog-api-key': apiKey };
    const out: LlmModelOption[] = [];
    let pageToken: string | undefined;

    for (let page = 0; page < 10; page++) {
      const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
      url.searchParams.set('pageSize', '200');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const body = (await this.getJson('gemini', url.toString(), headers, apiKey)) as {
        models?: {
          name?: unknown;
          displayName?: unknown;
          supportedGenerationMethods?: unknown;
        }[];
        nextPageToken?: unknown;
      };

      for (const m of body.models ?? []) {
        if (typeof m.name !== 'string') continue;
        // LangChain's ChatGoogleGenerativeAI wants the bare id, the API returns "models/<id>".
        const id = m.name.replace(/^models\//, '');
        if (!isGeminiChatModel(id, m.supportedGenerationMethods)) continue;
        out.push({ id, label: typeof m.displayName === 'string' ? m.displayName : id });
      }

      if (typeof body.nextPageToken !== 'string' || !body.nextPageToken) break;
      pageToken = body.nextPageToken;
    }

    return dedupe(out);
  }

  private async getJson(
    provider: LlmProviderId,
    url: string,
    headers: Record<string, string>,
    apiKey: string,
  ): Promise<unknown> {
    let res: Response;
    try {
      res = await fetch(url, { headers, signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
    } catch (err) {
      const reason = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'is unreachable';
      this.logger.warn(
        `Model list request to ${provider} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new ServiceUnavailableException(
        `${LLM_PROVIDER_LABELS[provider]} ${reason}. Could not load the model list.`,
      );
    }

    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }

    if (!res.ok) {
      // Providers sometimes echo the offending credential back in the error text,
      // and `sanitizeValue` only redacts by key *name* — so scrub the literal too,
      // before it reaches either the client or the log.
      const detail = scrubLiteral(providerErrorMessage(parsed), apiKey);
      this.logger.warn(`Model list request to ${provider} returned HTTP ${res.status}: ${detail ?? '(no body)'}`);
      throw new ServiceUnavailableException(
        `${LLM_PROVIDER_LABELS[provider]} rejected the model list request (HTTP ${res.status})${
          detail ? `: ${detail}` : ''
        }`,
      );
    }

    return parsed;
  }
}

/** Removes an exact credential from text a provider handed back. */
function scrubLiteral(text: string | null, secret: string): string | null {
  if (!text || !secret) return text;
  return text.split(secret).join('[REDACTED]');
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function dedupe(models: LlmModelOption[]): LlmModelOption[] {
  const seen = new Set<string>();
  return models.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
}

export function isOpenAiChatModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (OPENAI_NON_CHAT_PREFIXES.some((p) => lower.startsWith(p))) return false;
  return !OPENAI_NON_CHAT_SUBSTRINGS.some((s) => lower.includes(s));
}

export function isGeminiChatModel(id: string, supportedGenerationMethods: unknown): boolean {
  const lower = id.toLowerCase();
  if (GEMINI_NON_CHAT_SUBSTRINGS.some((s) => lower.includes(s))) return false;

  if (Array.isArray(supportedGenerationMethods)) {
    return supportedGenerationMethods.includes('generateContent');
  }
  // Newer responses drop the field entirely; keep the model rather than emptying
  // the picker on a schema change.
  return true;
}

/** Pulls a short, secret-free explanation out of a provider's error body. */
function providerErrorMessage(body: unknown): string | null {
  const safe = sanitizeValue(body) as { error?: unknown; message?: unknown } | null;
  if (!safe || typeof safe !== 'object') return null;

  const err = safe.error;
  const candidate =
    (typeof err === 'object' && err !== null && typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : null) ??
    (typeof err === 'string' ? err : null) ??
    (typeof safe.message === 'string' ? safe.message : null);

  if (!candidate) return null;
  return candidate.length > 200 ? `${candidate.slice(0, 200)}…` : candidate;
}
