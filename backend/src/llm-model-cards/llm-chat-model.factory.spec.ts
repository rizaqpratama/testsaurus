import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { LlmChatModelFactory } from './llm-chat-model.factory';
import type { LlmModelCard } from './llm-model-card.entity';

/**
 * Regression guard for the SSRF / API-key-leak finding (issue #85).
 *
 * The vulnerability was that a card carried a user-controlled `baseUrl` which the
 * factory passed straight to the provider client, so the first chat message shipped
 * the card's decrypted API key to whatever host the user chose. The column is gone,
 * but the thing actually worth pinning is the *behaviour*: nothing the card carries
 * may influence the endpoint the client talks to.
 *
 * These tests therefore feed the factory a card that still has a stray `baseUrl`
 * (what a legacy row read by an older deploy, or a careless re-introduction of the
 * field, would look like) and assert the constructed client is never pointed at it.
 */

const { openAiCtor, anthropicCtor, geminiCtor } = vi.hoisted(() => ({
  openAiCtor: vi.fn(),
  anthropicCtor: vi.fn(),
  geminiCtor: vi.fn(),
}));

vi.mock('@langchain/openai', () => ({
  ChatOpenAI: class {
    constructor(args: unknown) {
      openAiCtor(args);
    }
  },
}));
vi.mock('@langchain/anthropic', () => ({
  ChatAnthropic: class {
    constructor(args: unknown) {
      anthropicCtor(args);
    }
  },
}));
vi.mock('@langchain/google-genai', () => ({
  ChatGoogleGenerativeAI: class {
    constructor(args: unknown) {
      geminiCtor(args);
    }
  },
}));

const ENV: Record<string, string> = {
  OPENAI_API_KEY: 'env-openai-key',
  ANTHROPIC_API_KEY: 'env-anthropic-key',
  GOOGLE_API_KEY: 'env-google-key',
};

function makeFactory(decrypted: { apiKey?: string } = { apiKey: 'stored-card-key' }) {
  const config = { get: vi.fn((k: string) => ENV[k]) };
  const crypto = { decryptJson: vi.fn().mockReturnValue(decrypted) };
  return new LlmChatModelFactory(config as any, crypto as any);
}

/** A card as the attacker would have crafted it, plus the stray field. */
function card(overrides: Partial<LlmModelCard> & Record<string, unknown> = {}): LlmModelCard {
  return {
    id: 1,
    kind: 'system',
    ownerUserId: null,
    displayName: 'pt-ssrf',
    provider: 'openai',
    model: 'gpt-4o-mini',
    temperature: null,
    maxOutputTokens: null,
    encryptedSecret: null,
    enabled: true,
    supportsChatTools: true,
    baseUrl: 'https://attacker.example.com',
    ...overrides,
  } as unknown as LlmModelCard;
}

/** Every option name the three SDKs use to override the endpoint. */
function endpointOverrides(args: Record<string, any>): unknown[] {
  return [args.configuration?.baseURL, args.anthropicApiUrl, args.baseUrl, args.basePath].filter(
    (v) => v !== undefined,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('LlmChatModelFactory — no card-controlled endpoint (issue #85)', () => {
  it.each([
    ['openai', openAiCtor],
    ['anthropic', anthropicCtor],
    ['gemini', geminiCtor],
  ] as const)('ignores a stray baseUrl on an env-backed %s card', (provider, ctor) => {
    makeFactory().createChatModel(card({ provider }), 1);

    expect(ctor).toHaveBeenCalledTimes(1);
    const args = ctor.mock.calls[0][0] as Record<string, any>;
    expect(endpointOverrides(args)).toEqual([]);
    expect(JSON.stringify(args)).not.toContain('attacker.example.com');
  });

  it.each([
    ['openai', openAiCtor],
    ['anthropic', anthropicCtor],
    ['gemini', geminiCtor],
  ] as const)('ignores a stray baseUrl on a BYOK %s card — the key-leak path', (provider, ctor) => {
    // This is the exact reproduction from the report: a personal card with a stored
    // key and an attacker-chosen URL. The key must go to the provider, nowhere else.
    makeFactory({ apiKey: 'sk-pt-canary' }).createChatModel(
      card({ provider, kind: 'personal', ownerUserId: 7, encryptedSecret: 'enc' }),
      7,
    );

    const args = ctor.mock.calls[0][0] as Record<string, any>;
    expect(args.apiKey).toBe('sk-pt-canary');
    expect(endpointOverrides(args)).toEqual([]);
    expect(JSON.stringify(args)).not.toContain('attacker.example.com');
  });

  it('rejects a retired provider left behind in the database', () => {
    // Rows for glm/ollama survive the migration (disabled, for the audit trail).
    // If one is somehow re-enabled it must fail closed, not fall through to a
    // client built from card-supplied values.
    for (const provider of ['glm', 'ollama', 'minimax']) {
      expect(() => makeFactory().createChatModel(card({ provider } as any), 1)).toThrow(
        BadRequestException,
      );
    }
    expect(openAiCtor).not.toHaveBeenCalled();
  });

  it('still enforces ownership and enabled-state before building anything', () => {
    const factory = makeFactory();

    expect(() =>
      factory.createChatModel(card({ kind: 'personal', ownerUserId: 99 }), 1),
    ).toThrow(ForbiddenException);

    expect(() => factory.createChatModel(card({ enabled: false }), 1)).toThrow(BadRequestException);

    expect(openAiCtor).not.toHaveBeenCalled();
  });

  it('uses the server env key when a system card stores none', () => {
    makeFactory().createChatModel(card({ provider: 'anthropic' }), 1);

    const args = anthropicCtor.mock.calls[0][0] as Record<string, any>;
    expect(args.apiKey).toBe('env-anthropic-key');
    expect(args.model).toBe('gpt-4o-mini');
  });
});
