import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { CucumberStudioClient } from '../src/test-management/adapters/cucumber-studio.client';

const path = '/api/projects/contract/folders';
const payload = { data: [{ id: 'folder-1', type: 'folders', attributes: {} }] };
function fixture(fallback = { accessToken: 'env-token', clientId: 'env-client', uid: 'env-uid' }) {
  const users = { resolveCucumberCredentials: vi.fn().mockResolvedValue(null) };
  const system = { cucumber: vi.fn().mockReturnValue(fallback) };
  const cache = { get: vi.fn().mockResolvedValue(undefined), set: vi.fn().mockResolvedValue(undefined) };
  return { client: new CucumberStudioClient(users as any, system as any, cache as any), users, system, cache, fallback };
}

beforeEach(() => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it('uses complete Identity user credentials at the fixed origin and retains raw-cache semantics', async () => {
  const { client, users, cache } = fixture();
  users.resolveCucumberCredentials.mockResolvedValue({ accessToken: 'user-token', clientId: 'user-client', uid: 'user-uid' });
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
  vi.stubGlobal('fetch', request);
  await expect(client.fetch(path, 7)).resolves.toEqual(payload);
  expect(users.resolveCucumberCredentials).toHaveBeenCalledWith(7);
  expect(request).toHaveBeenCalledWith(`https://studio.cucumberstudio.com${path}`, { headers: {
    'access-token': 'user-token', client: 'user-client', uid: 'user-uid', Accept: 'application/vnd.api+json; version=1',
  } });
  expect(cache.set).toHaveBeenCalledWith(`cucumber:raw:${path}`, payload, 600_000);
});

it('falls back to the complete server triple when the user triple is incomplete', async () => {
  const { client, users } = fixture();
  users.resolveCucumberCredentials.mockResolvedValue({ accessToken: 'partial-token', clientId: null, uid: 'partial-uid' });
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
  vi.stubGlobal('fetch', request);
  await client.fetch(path, 7);
  expect(request.mock.calls[0][1].headers).toMatchObject({ 'access-token': 'env-token', client: 'env-client', uid: 'env-uid' });
});

it('captures the existing server fallback at construction time', async () => {
  const { client, system, fallback } = fixture();
  fallback.accessToken = 'changed-later';
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
  vi.stubGlobal('fetch', request);
  await client.fetch(path);
  expect(system.cucumber).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][1].headers['access-token']).toBe('env-token');
});

it('checks enabled credentials before returning a raw-cache hit', async () => {
  const { client, users, cache } = fixture();
  cache.get.mockResolvedValue(payload);
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  await expect(client.fetch(path, 7)).resolves.toEqual(payload);
  expect(users.resolveCucumberCredentials).toHaveBeenCalledWith(7);
  expect(request).not.toHaveBeenCalled();
});

it('rejects disabled credentials before reading cache or making a network request', async () => {
  const { client, cache } = fixture({ accessToken: '', clientId: '', uid: '' });
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  await expect(client.fetch(path)).rejects.toThrow(ServiceUnavailableException);
  expect(cache.get).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it('retains upstream-status and unreachable error translation without caching failures', async () => {
  const { client, cache } = fixture();
  const request = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 }).mockRejectedValueOnce(new Error('offline'));
  vi.stubGlobal('fetch', request);
  await expect(client.fetch(path)).rejects.toThrow(`Cucumber Studio returned 503 for ${path}`);
  await expect(client.fetch(path)).rejects.toThrow('Cucumber Studio is unreachable');
  expect(cache.set).not.toHaveBeenCalled();
});

it('routes only the explicit Identity fixture credentials to the local source', async () => {
  vi.stubEnv('E2E_CUCUMBER_FIXTURE', 'true');
  const { client, users } = fixture({ accessToken: 'e2e-fixture-token', clientId: 'e2e-fixture-client', uid: 'e2e-fixture-user' });
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
  vi.stubGlobal('fetch', request);
  await client.fetch(path);
  expect(request.mock.calls[0][0]).toBe(`http://fake-cucumber:3903${path}`);
  request.mockClear();
  users.resolveCucumberCredentials.mockResolvedValue({ accessToken: 'personal-token', clientId: 'personal-client', uid: 'personal-user' });
  await expect(client.fetch(path, 7)).rejects.toThrow(ServiceUnavailableException);
  expect(request).not.toHaveBeenCalled();
});
