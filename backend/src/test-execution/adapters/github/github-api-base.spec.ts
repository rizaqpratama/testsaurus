import { afterEach, describe, expect, it } from 'vitest';
import {
  E2E_GITHUB_FIXTURE_ORIGIN,
  E2E_GITHUB_FIXTURE_TOKEN,
  GITHUB_API_ORIGIN,
  githubApiBase,
} from './github-api-base';

describe('githubApiBase()', () => {
  const original = process.env.E2E_GITHUB_FIXTURE;
  afterEach(() => {
    if (original === undefined) delete process.env.E2E_GITHUB_FIXTURE;
    else process.env.E2E_GITHUB_FIXTURE = original;
  });

  it('uses the fixture only with the switch on and the exact sentinel token', () => {
    process.env.E2E_GITHUB_FIXTURE = 'true';
    expect(githubApiBase(E2E_GITHUB_FIXTURE_TOKEN)).toBe(E2E_GITHUB_FIXTURE_ORIGIN);
  });

  it('never redirects a real token, even with the switch on', () => {
    process.env.E2E_GITHUB_FIXTURE = 'true';
    expect(githubApiBase('ghp_real_token')).toBe(GITHUB_API_ORIGIN);
  });

  it('ignores the sentinel token when the switch is off', () => {
    delete process.env.E2E_GITHUB_FIXTURE;
    expect(githubApiBase(E2E_GITHUB_FIXTURE_TOKEN)).toBe(GITHUB_API_ORIGIN);
    process.env.E2E_GITHUB_FIXTURE = 'false';
    expect(githubApiBase(E2E_GITHUB_FIXTURE_TOKEN)).toBe(GITHUB_API_ORIGIN);
  });
});
