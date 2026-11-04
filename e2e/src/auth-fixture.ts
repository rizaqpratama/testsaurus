import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { loadRuntimeState } from './runtime-state';

/** Test-owned Auth0 v4 stateless session; production SDK still decrypts/validates it. */
export async function authenticate(page: Page, request: APIRequestContext, baseURL: string, sub = 'auth0|e2e-smoke') {
  const state = loadRuntimeState();
  if (!state?.authURL || !state.apiURL) throw new Error('Isolated E2E auth/API runtime state is required');
  const issued = await request.get(`${state.authURL}/test/token?sub=${encodeURIComponent(sub)}`, { ignoreHTTPSErrors: true });
  expect(issued.ok()).toBeTruthy();
  const { token, user, expiresAt } = await issued.json();
  const headers = { Authorization: `Bearer ${token}` };
  const synced = await request.post(`${state.apiURL}/users/sync`, { headers, data: user });
  expect(synced.ok(), await synced.text()).toBeTruthy();
  const payload = { user, tokenSet: { accessToken: token, expiresAt, scope: 'openid profile email', audience: 'https://testsaurus-e2e-api' }, internal: { sid: sub, createdAt: Math.floor(Date.now() / 1000) }, exp: expiresAt };
  // Match the installed SDK's HKDF info, JWE algorithm and session cookie name.
  const key = Buffer.from(hkdfSync('sha256', '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', '', 'JWE CEK', 32));
  const protectedHeader = Buffer.from(JSON.stringify({ enc: 'A256GCM', alg: 'dir' })).toString('base64url');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(protectedHeader));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  const cookie = [protectedHeader, '', iv.toString('base64url'), encrypted.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
  await page.context().addCookies([{ name: '__session', value: cookie, url: baseURL, httpOnly: true, secure: false, sameSite: 'Lax' }]);
  return { apiURL: state.apiURL, headers, user: (await synced.json()).data };
}
