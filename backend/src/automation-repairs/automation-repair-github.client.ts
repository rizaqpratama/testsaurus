import { Injectable } from '@nestjs/common';

export const REPAIR_REPOSITORY = 'ninja-van/qa-cs---py';

@Injectable()
export class AutomationRepairGithubClient {
  async request<T>(token: string, path: string, method = 'GET', body?: unknown, allowMissing = false): Promise<T | null> {
    const response = await fetch(`https://api.github.com/repos/${REPAIR_REPOSITORY}${path}`, {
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
