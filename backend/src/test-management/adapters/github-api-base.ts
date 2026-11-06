// Mirrors github/github-api-base.ts: test-management cannot import another owner's internals.
export const GITHUB_API_ORIGIN = 'https://api.github.com';
export const E2E_GITHUB_FIXTURE_ORIGIN = 'http://fake-github:3905';
export const E2E_GITHUB_FIXTURE_TOKEN = 'e2e-fixture-github-token';

/**
 * Origin for outbound GitHub REST calls. The isolated E2E stack may fake this
 * boundary, but only when the explicit fixture switch is on AND the request
 * carries the exact sentinel token, so a real PAT is never sent to the fixture
 * and the switch alone cannot redirect real credentials.
 */
export function githubApiBase(token: string): string {
  return process.env.E2E_GITHUB_FIXTURE === 'true' && token === E2E_GITHUB_FIXTURE_TOKEN
    ? E2E_GITHUB_FIXTURE_ORIGIN
    : GITHUB_API_ORIGIN;
}
