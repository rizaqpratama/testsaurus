import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validRepairRepository } from './automation-repair-repository';

/** Backend-only boundary for the platform publishing identity.
 * A future GitHub App implementation can resolve an installation token per repository.
 */
@Injectable()
export class AutomationRepairPublishingCredentials {
  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return this.configuredToken() !== null;
  }

  async tokenForRepository(repository: string): Promise<string> {
    if (!validRepairRepository(repository)) throw new Error('Invalid GitHub repair repository');
    const token = this.configuredToken();
    if (!token) throw new ServiceUnavailableException('Draft PR publishing is not configured. Ask the platform administrator to configure GitHub publishing.');
    return token;
  }

  private configuredToken(): string | null {
    const token = this.config.get<string>('AUTOMATION_REPAIR_GITHUB_TOKEN')?.trim();
    return token && !/\s/.test(token) ? token : null;
  }
}
