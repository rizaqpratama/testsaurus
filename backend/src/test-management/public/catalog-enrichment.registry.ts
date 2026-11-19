import { Injectable } from '@nestjs/common';

/** Post-commit enrichment only; these hooks never participate in catalog writes. */
export interface CatalogEnrichment {
  scheduleEmbed(testCaseId: number): void;
  warnDuplicate(testCaseId: number, content: string, projectId: number): void;
}

@Injectable()
export class CatalogEnrichmentRegistry {
  private handler?: CatalogEnrichment;

  register(handler: CatalogEnrichment): void {
    if (this.handler) throw new Error('Catalog enrichment is already registered');
    this.handler = handler;
  }

  scheduleEmbed(testCaseId: number): void { this.handler?.scheduleEmbed(testCaseId); }
  warnDuplicate(testCaseId: number, content: string, projectId: number): void {
    this.handler?.warnDuplicate(testCaseId, content, projectId);
  }
}
