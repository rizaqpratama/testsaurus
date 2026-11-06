import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { modelCredentialsFixture } from '../../test/fixtures/model-credentials.fixture';
import { LlmChatModelFactory } from './llm-chat-model.factory';
import type { LlmModelCard } from '../intelligence/domain/llm-model-card.entity';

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
  return new LlmChatModelFactory(modelCredentialsFixture(config, crypto));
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

/**
 * Regression guard for the gpt-5.x tool-calling failure.
 *
 * `reasoning_effort` and function tools cannot be combined on
 * `/v1/chat/completions` — OpenAI rejects the pair with a 400 and points at
 * `/v1/responses`. Since every chat card is bound to tools (`chat-graph.ts`
 * calls `llm.bindTools`), any card we hand a `reasoningEffort` must be built
 * against the Responses API instead.
 */
describe('LlmChatModelFactory — OpenAI reasoning models talk to the Responses API', () => {
  it('routes a reasoning model through /v1/responses when an effort is requested', () => {
    makeFactory().createChatModel(card({ model: 'gpt-5.6-luna' }), 1, {
      reasoningEffort: 'medium',
    });

    const args = openAiCtor.mock.calls[0][0] as Record<string, any>;
    expect(args.reasoningEffort).toBe('medium');
    expect(args.useResponsesApi).toBe(true);
    // Chat completions never persisted anything server-side; the Responses API
    // stores by default, so retention has to be opted out of explicitly.
    expect(args.zdrEnabled).toBe(true);
  });

  it('does the same for a BYOK card', () => {
    makeFactory({ apiKey: 'sk-byok' }).createChatModel(
      card({ model: 'o4-mini', kind: 'personal', ownerUserId: 7, encryptedSecret: 'enc' }),
      7,
      { reasoningEffort: 'low' },
    );

    const args = openAiCtor.mock.calls[0][0] as Record<string, any>;
    expect(args.apiKey).toBe('sk-byok');
    expect(args.reasoningEffort).toBe('low');
    expect(args.useResponsesApi).toBe(true);
  });

  it('leaves non-reasoning models on chat completions', () => {
    makeFactory().createChatModel(card({ model: 'gpt-4o-mini' }), 1, {
      reasoningEffort: 'medium',
    });

    const args = openAiCtor.mock.calls[0][0] as Record<string, any>;
    expect(args.reasoningEffort).toBeUndefined();
    expect(args.useResponsesApi).toBeUndefined();
  });

  it('leaves a reasoning model on chat completions when no effort is requested', () => {
    makeFactory().createChatModel(card({ model: 'gpt-5.6-luna' }), 1);

    const args = openAiCtor.mock.calls[0][0] as Record<string, any>;
    expect(args.reasoningEffort).toBeUndefined();
    expect(args.useResponsesApi).toBeUndefined();
  });
});
