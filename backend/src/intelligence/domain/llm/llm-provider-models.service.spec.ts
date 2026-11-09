import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { modelCredentialsFixture } from '../../../../test/fixtures/model-credentials.fixture';
import { LlmProviderModelsService } from './llm-provider-models.service';

type FetchStub = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function makeService(overrides: {
  card?: Record<string, unknown> | null;
  env?: Record<string, string>;
  decrypted?: { apiKey?: string };
} = {}) {
  const cardRepo = { findOne: vi.fn().mockResolvedValue(overrides.card ?? null) };
  const crypto = { decryptJson: vi.fn().mockReturnValue(overrides.decrypted ?? { apiKey: 'card-key-1234' }) };
  const config = { get: vi.fn((k: string) => overrides.env?.[k]) };

  const service = new LlmProviderModelsService(cardRepo as any, modelCredentialsFixture(config, crypto));
  return { service, cardRepo, crypto, config };
}

let fetchStub: FetchStub;

beforeEach(() => {
  fetchStub = vi.fn();
  vi.stubGlobal('fetch', fetchStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('LlmProviderModelsService — provider parsing', () => {
  it('parses OpenAI models newest-first and drops non-chat families', async () => {
    fetchStub.mockResolvedValue(
      jsonResponse({
        data: [
          { id: 'gpt-4.1', created: 100 },
          { id: 'text-embedding-3-large', created: 900 },
          { id: 'whisper-1', created: 900 },
          { id: 'dall-e-3', created: 900 },
          { id: 'omni-moderation-latest', created: 900 },
          { id: 'gpt-4o-audio-preview', created: 900 },
          { id: 'gpt-5.4', created: 500 },
          { id: 'davinci-002', created: 900 },
        ],
      }),
    );

    const { service } = makeService();
    const models = await service.list('openai', 'sk-test-key');

    expect(models).toEqual([
      { id: 'gpt-5.4', label: 'gpt-5.4' },
      { id: 'gpt-4.1', label: 'gpt-4.1' },
    ]);

    const [url, init] = fetchStub.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/models');
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer sk-test-key' });
  });

  it('uses Anthropic display names and follows pagination', async () => {
    fetchStub
      .mockResolvedValueOnce(
        jsonResponse({
          data: [{ id: 'claude-opus-5', display_name: 'Claude Opus 5' }],
          has_more: true,
          last_id: 'claude-opus-5',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ data: [{ id: 'claude-haiku-4-5', display_name: 'Claude Haiku 4.5' }], has_more: false }),
      );

    const { service } = makeService();
    const models = await service.list('anthropic', 'sk-ant-key');

    expect(models).toEqual([
      { id: 'claude-opus-5', label: 'Claude Opus 5' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    ]);

    expect(fetchStub).toHaveBeenCalledTimes(2);
    const [firstUrl, firstInit] = fetchStub.mock.calls[0];
    expect((firstInit as RequestInit).headers).toMatchObject({
      'x-api-key': 'sk-ant-key',
      'anthropic-version': '2023-06-01',
    });
    expect(firstUrl).toContain('limit=100');
    expect(fetchStub.mock.calls[1][0]).toContain('after_id=claude-opus-5');
  });

  it('strips the models/ prefix, filters on generateContent, and follows pageToken', async () => {
    fetchStub
      .mockResolvedValueOnce(
        jsonResponse({
          models: [
            {
              name: 'models/gemini-3.6-flash',
              displayName: 'Gemini 3.6 Flash',
              supportedGenerationMethods: ['generateContent', 'countTokens'],
            },
            {
              name: 'models/text-embedding-004',
              displayName: 'Embedding 004',
              supportedGenerationMethods: ['embedContent'],
            },
          ],
          nextPageToken: 'page-2',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          models: [{ name: 'models/gemini-3.5-flash', displayName: 'Gemini 3.5 Flash' }],
        }),
      );

    const { service } = makeService();
    const models = await service.list('gemini', 'goog-key');

    // The second page has no supportedGenerationMethods at all — kept, not dropped,
    // so a response-schema change can't silently empty the picker.
    expect(models).toEqual([
      { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash' },
      { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
    ]);

    const [firstUrl, firstInit] = fetchStub.mock.calls[0];
    expect((firstInit as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'goog-key' });
    // The key must never ride in the query string, where it would reach access logs.
    expect(firstUrl).not.toContain('goog-key');
    expect(fetchStub.mock.calls[1][0]).toContain('pageToken=page-2');
  });

  it('drops obvious non-chat Gemini families when the capability field is missing', async () => {
    fetchStub.mockResolvedValue(
      jsonResponse({
        models: [
          { name: 'models/gemini-embedding-001', displayName: 'Gemini Embedding' },
          { name: 'models/gemini-3.6-flash', displayName: 'Gemini 3.6 Flash' },
        ],
      }),
    );

    const { service } = makeService();
    await expect(service.list('gemini', 'goog-key')).resolves.toEqual([
      { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash' },
    ]);
  });

  it('drops Gemini speech models even though they advertise generateContent', async () => {
    // Verified against the live API: the TTS models really do list generateContent,
    // so the capability check alone would let them into a chat picker.
    fetchStub.mockResolvedValue(
      jsonResponse({
        models: [
          {
            name: 'models/gemini-2.5-flash-preview-tts',
            displayName: 'Gemini 2.5 Flash Preview TTS',
            supportedGenerationMethods: ['countTokens', 'generateContent'],
          },
          {
            name: 'models/gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            supportedGenerationMethods: ['generateContent', 'countTokens'],
          },
        ],
      }),
    );

    const { service } = makeService();
    await expect(service.list('gemini', 'goog-key')).resolves.toEqual([
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    ]);
  });
});

describe('LlmProviderModelsService — errors and caching', () => {
  it('maps a provider rejection to 503 with the provider message, not the raw body', async () => {
    fetchStub.mockResolvedValue(
      jsonResponse({ error: { message: 'Incorrect API key provided', type: 'invalid_request_error' } }, 401),
    );

    const { service } = makeService();
    await expect(service.list('openai', 'sk-bad')).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.list('openai', 'sk-bad')).rejects.toThrow(/HTTP 401.*Incorrect API key provided/);
  });

  it('never echoes the supplied key back in the error', async () => {
    fetchStub.mockResolvedValue(jsonResponse({ error: { message: 'bad key sk-secret-value' } }, 401));

    const { service } = makeService();
    await expect(service.list('openai', 'sk-secret-value')).rejects.toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('sk-secret-value') }),
    );
  });

  it('reports a timeout as unavailable rather than leaking the transport error', async () => {
    const timeout = Object.assign(new Error('The operation was aborted'), { name: 'TimeoutError' });
    fetchStub.mockRejectedValue(timeout);

    const { service } = makeService();
    await expect(service.list('anthropic', 'k')).rejects.toThrow(/timed out/);
  });

  it('serves a repeat call from cache without hitting the provider again', async () => {
    fetchStub.mockResolvedValue(jsonResponse({ data: [{ id: 'gpt-5.4', created: 1 }] }));

    const { service } = makeService();
    await service.list('openai', 'sk-key');
    await service.list('openai', 'sk-key');
    expect(fetchStub).toHaveBeenCalledTimes(1);

    // A different key is a different cache entry.
    await service.list('openai', 'sk-other');
    expect(fetchStub).toHaveBeenCalledTimes(2);

    service.invalidate('openai', 'sk-key');
    await service.list('openai', 'sk-key');
    expect(fetchStub).toHaveBeenCalledTimes(3);
  });
});

describe('LlmProviderModelsService — credential resolution', () => {
  const listOk = () => fetchStub.mockResolvedValue(jsonResponse({ data: [{ id: 'gpt-5.4', created: 1 }] }));

  it('prefers the typed key over the card and the env key', async () => {
    listOk();
    const { service, cardRepo } = makeService({
      card: { id: 7, kind: 'personal', ownerUserId: 1, provider: 'openai', encryptedSecret: 'enc' },
      env: { OPENAI_API_KEY: 'env-key' },
    });

    const key = await service.resolveApiKey('openai', { apiKey: 'typed-key', modelCardId: 7, userId: 1 });
    expect(key).toBe('typed-key');
    expect(cardRepo.findOne).not.toHaveBeenCalled();
  });

  it('falls back to the card key, then the env key', async () => {
    const withCard = makeService({
      card: { id: 7, kind: 'personal', ownerUserId: 1, provider: 'openai', encryptedSecret: 'enc' },
      env: { OPENAI_API_KEY: 'env-key' },
      decrypted: { apiKey: 'card-key-1234' },
    });
    await expect(withCard.service.resolveApiKey('openai', { modelCardId: 7, userId: 1 })).resolves.toBe(
      'card-key-1234',
    );

    // A card with no stored secret falls through to the environment.
    const envOnly = makeService({
      card: { id: 7, kind: 'system', ownerUserId: null, provider: 'openai', encryptedSecret: null },
      env: { OPENAI_API_KEY: 'env-key' },
    });
    await expect(envOnly.service.resolveApiKey('openai', { modelCardId: 7, userId: 1 })).resolves.toBe('env-key');
  });

  it('refuses to read a personal card belonging to someone else', async () => {
    const { service } = makeService({
      card: { id: 7, kind: 'personal', ownerUserId: 99, provider: 'openai', encryptedSecret: 'enc' },
    });

    await expect(service.resolveApiKey('openai', { modelCardId: 7, userId: 1 })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('refuses to send a card key to a provider the card is not for', async () => {
    const { service } = makeService({
      card: { id: 7, kind: 'system', ownerUserId: null, provider: 'anthropic', encryptedSecret: 'enc' },
      env: { OPENAI_API_KEY: 'env-key' },
    });

    await expect(service.resolveApiKey('openai', { modelCardId: 7, userId: 1 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('throws when no credential is available at all', async () => {
    const { service } = makeService({ env: {} });
    await expect(service.resolveApiKey('gemini', { userId: 1 })).rejects.toThrow(/GOOGLE_API_KEY/);
  });
});

it('uses the local Gemini model list only with the fixture switch and exact sentinel key', async () => {
  vi.stubEnv('E2E_LLM_FIXTURE', 'true');
  fetchStub.mockResolvedValue(jsonResponse({ models: [] }));
  await makeService().service.listForRequest('gemini', { apiKey: 'e2e-fixture-key', userId: 1 });
  expect(String(fetchStub.mock.calls[0][0])).toContain('http://fake-llm:3904/v1beta/models');
  fetchStub.mockClear();
  await makeService().service.listForRequest('gemini', { apiKey: 'personal-key', userId: 1 });
  expect(String(fetchStub.mock.calls[0][0])).toContain('https://generativelanguage.googleapis.com/v1beta/models');
  vi.stubEnv('E2E_LLM_FIXTURE', 'false');
  fetchStub.mockClear();
  await makeService().service.listForRequest('gemini', { apiKey: 'e2e-fixture-key', userId: 1 });
  expect(String(fetchStub.mock.calls[0][0])).toContain('https://generativelanguage.googleapis.com/v1beta/models');
});
