import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SystemAtlassianCredentials { email: string | undefined; token: string | undefined; }
export interface SystemCucumberCredentials { accessToken: string | null; clientId: string | null; uid: string | null; }

/** Server-configured fallback credentials; transport endpoints remain with their integration owners. */
@Injectable()
export class SystemIntegrationCredentialsFacade {
  constructor(private readonly config: ConfigService) {}
  atlassianBot(): SystemAtlassianCredentials {
    return { email: this.config.get<string>('JIRA_USER_EMAIL'), token: this.config.get<string>('JIRA_API_TOKEN') };
  }
  cucumber(): SystemCucumberCredentials {
    return { accessToken: this.config.get<string>('CUCUMBER_ACCESS_TOKEN') ?? null,
      clientId: this.config.get<string>('CUCUMBER_CLIENT_ID') ?? null, uid: this.config.get<string>('CUCUMBER_UID') ?? null };
  }
}
