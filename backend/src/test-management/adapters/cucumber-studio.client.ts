import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { IdentityFacade } from '../../identity/public/identity.facade';
import { SystemIntegrationCredentialsFacade } from '../../identity/public/system-integration-credentials.facade';
import { CucumberSource } from '../domain/cucumber-source';
import { JsonApiResponse } from '../domain/cucumber-source.types';

type CucumberCredentials = {
  accessToken: string;
  clientId: string;
  uid: string;
};

function toCompleteCredentials(
  creds: { accessToken?: string | null; clientId?: string | null; uid?: string | null },
): CucumberCredentials | null {
  if (creds.accessToken && creds.clientId && creds.uid) {
    return {
      accessToken: creds.accessToken,
      clientId: creds.clientId,
      uid: creds.uid,
    };
  }
  return null;
}

@Injectable()
export class CucumberStudioClient implements CucumberSource {
  private readonly logger = new Logger('CucumberImportService');
  // The local E2E stack may fake only the remote source boundary. Require the
  // explicit fixture switch and all three fixture credentials so real user or
  // platform credentials can never be sent to the local fixture service.
  private readonly baseUrl: string;
  private readonly fallbackAccessToken: string | null;
  private readonly fallbackClientId: string | null;
  private readonly fallbackUid: string | null;
  constructor(
    private readonly usersService: IdentityFacade,
    private readonly systemCredentials: SystemIntegrationCredentialsFacade,
    @Inject(CACHE_MANAGER) private readonly cache: Cache
  ) {
    const fallback = this.systemCredentials.cucumber();
    this.baseUrl = process.env.E2E_CUCUMBER_FIXTURE === 'true' &&
      fallback.accessToken === 'e2e-fixture-token' &&
      fallback.clientId === 'e2e-fixture-client' &&
      fallback.uid === 'e2e-fixture-user'
        ? 'http://fake-cucumber:3903'
        : 'https://studio.cucumberstudio.com';
    this.fallbackAccessToken = fallback.accessToken;
    this.fallbackClientId = fallback.clientId;
    this.fallbackUid = fallback.uid;

    if (!this.fallbackAccessToken || !this.fallbackClientId || !this.fallbackUid) {
      this.logger.warn(
        'Cucumber Studio env vars not set — CUCUMBER_ACCESS_TOKEN, CUCUMBER_CLIENT_ID, CUCUMBER_UID',
      );
    }
  }

  async isEnabled(userId?: number): Promise<boolean> {
    const creds = await this.resolveCredentials(userId);
    return !!creds;
  }

  private async getCredentials(userId: number): Promise<CucumberCredentials | null> {
    const userCreds = await this.usersService.resolveCucumberCredentials(userId);
    if (userCreds) {
      const complete = toCompleteCredentials({
        accessToken: userCreds.accessToken,
        clientId: userCreds.clientId,
        uid: userCreds.uid,
      });
      if (complete) return complete;
    }

    return toCompleteCredentials({
      accessToken: this.fallbackAccessToken,
      clientId: this.fallbackClientId,
      uid: this.fallbackUid,
    });
  }

  private async resolveCredentials(userId?: number): Promise<CucumberCredentials | null> {
    if (userId) {
      return this.getCredentials(userId);
    }
    return toCompleteCredentials({
      accessToken: this.fallbackAccessToken,
      clientId: this.fallbackClientId,
      uid: this.fallbackUid,
    });
  }

  private async authHeaders(userId?: number): Promise<Record<string, string>> {
    const creds = await this.resolveCredentials(userId);
    if (this.baseUrl === 'http://fake-cucumber:3903' &&
      (creds?.accessToken !== 'e2e-fixture-token' || creds.clientId !== 'e2e-fixture-client' || creds.uid !== 'e2e-fixture-user')) {
      throw new ServiceUnavailableException('Cucumber fixture accepts only fixture credentials');
    }
    return {
      'access-token': creds?.accessToken ?? '',
      client: creds?.clientId ?? '',
      uid: creds?.uid ?? '',
      Accept: 'application/vnd.api+json; version=1',
    };
  }

  private getRawCacheKey(path: string): string {
    return `cucumber:raw:${path}`;
  }

  async fetch(path: string, userId?: number): Promise<JsonApiResponse> {
    if (!(await this.isEnabled(userId))) {
      throw new ServiceUnavailableException('Cucumber Studio credentials not configured');
    }

    const cacheKey = this.getRawCacheKey(path);
    const hit = await this.cache.get<JsonApiResponse>(cacheKey);
    if (hit) return hit;

    const url = `${this.baseUrl}${path}`;
    const start = Date.now();
    let res: Response;
    try {
      res = await fetch(url, { headers: await this.authHeaders(userId) });
    } catch (err: any) {
      this.logger.error(`Cucumber Studio request failed: ${url}`, err?.message);
      throw new ServiceUnavailableException('Cucumber Studio is unreachable');
    }
    const ms = Date.now() - start;
    if (!res.ok) {
      this.logger.debug(`GET ${path} → ${res.status} (${ms}ms)`);
      throw new ServiceUnavailableException(
        `Cucumber Studio returned ${res.status} for ${path}`,
      );
    }

    const body = await res.json() as JsonApiResponse;
    await this.cache.set(cacheKey, body, 600_000);
    return body;
  }
}
