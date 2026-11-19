import { Injectable } from '@nestjs/common';
import { SemanticSearchService } from '../../domain/embedding/semantic-search.service';

/**
 * Server-wide feature availability, so the UI can disable what the server
 * cannot do instead of showing it and returning nothing.
 *
 * `semanticSearch` needs both GOOGLE_API_KEY and a working pgvector; without
 * either, every semantic path returns an empty list rather than throwing,
 * which is indistinguishable from "no matches" to the client.
 */
@Injectable()
export class GetServerCapabilitiesUseCase {
  constructor(private readonly semanticSearch: SemanticSearchService) {}

  execute(_input: Record<string, never> = {}): { semanticSearch: boolean } {
    return { semanticSearch: this.semanticSearch.isEnabled };
  }
}
