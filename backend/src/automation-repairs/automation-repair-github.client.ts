import { Injectable } from '@nestjs/common';

import { validRepairRepository } from './automation-repair-repository';

@Injectable()
export class AutomationRepairGithubClient {
  async verifyToken(token: string): Promise<void> {
    await this.send(token, '/user');
  }

  async request<T>(token: string, repository: string, path: string, method = 'GET', body?: unknown, allowMissing = false): Promise<T | null> {
    if (!validRepairRepository(repository) || (path && !path.startsWith('/'))) throw new Error('Invalid GitHub repair repository or API path');
    return this.send<T>(token, `/repos/${repository}${path}`, method, body, allowMissing);
  }

  private async send<T>(token: string, path: string, method = 'GET', body?: unknown, allowMissing = false): Promise<T | null> {
    const response = await fetch(`https://api.github.com${path}`, {
      method,
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2026-03-10',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) {
      // Do not echo upstream bodies or headers: they may contain credential data.
      throw new Error(`GitHub returned HTTP ${response.status}. Check repository access, token permissions, and organization approval.`);
    }
    return response.json() as Promise<T>;
  }
}
