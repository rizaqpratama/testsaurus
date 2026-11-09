import { Controller, Get } from '@nestjs/common';
import { SkipAuth } from './identity/public/skip-auth.decorator';
import { SemanticSearchService } from './intelligence/domain/embedding/semantic-search.service';

@Controller()
export class AppController {
  constructor(private readonly semanticSearch: SemanticSearchService) {}

  // Excluded from the global api/v1 prefix in main.ts, so this stays at /health.
  @Get('health')
  @SkipAuth()
  health() {
    return { status: 'ok' };
  }

  /**
   * Server-wide feature availability, so the UI can disable what the server
   * cannot do instead of showing it and returning nothing.
   *
   * `semanticSearch` needs both GOOGLE_API_KEY and a working pgvector; without
   * either, every semantic path returns an empty list rather than throwing,
   * which is indistinguishable from "no matches" to the client.
   */
  @Get('capabilities')
  capabilities() {
    return { semanticSearch: this.semanticSearch.isEnabled };
  }
}
