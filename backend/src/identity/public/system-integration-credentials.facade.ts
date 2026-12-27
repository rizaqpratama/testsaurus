import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SystemAtlassianCredentials { email: string | undefined; token: string | undefined; }

/** Server-configured fallback credentials; transport endpoints remain with their integration owners. */
@Injectable()
export class SystemIntegrationCredentialsFacade {
  constructor(private readonly config: ConfigService) {}
  atlassianBot(): SystemAtlassianCredentials {
    return { email: this.config.get<string>('JIRA_USER_EMAIL'), token: this.config.get<string>('JIRA_API_TOKEN') };
  }
}
