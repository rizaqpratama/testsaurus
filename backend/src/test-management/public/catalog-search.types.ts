export const MAX_CATALOG_SEARCH_PAGE_SIZE = 1000;

export interface CatalogEmbeddingInput {
  id: number; title: string; content: string; tagNames: string[];
  metadata: Array<{ key: string; value: string }>; actionHashes: string[] | null;
}
export interface CatalogSearchDocument {
  id: number; fingerprint: string; actionHashes: string[];
  text: { scenario: string; when: string; then: string; given: string; tags: string };
}
export interface CatalogSemanticSelection {
  includeDeprecated?: boolean;
  queryText: string; queryTags: string[]; tagsAsFilter: boolean; scoreTagOverlap: boolean;
  projectId: number | null; status?: string[]; priority?: string[];
  automationTestCoverage?: string[]; folderId?: number | null;
  metadata?: Array<{ key: string; value: string }>; excludeId?: number | null;
}
/** Catalog policy and text/tag evidence; vector data stays with Intelligence. */
export interface CatalogSemanticCandidate {
  id: number; refId: string; title: string; projectId: number; folderId: number | null;
  status: string; priority: string; actionHashes: string[] | null; textScore: number; tagScore: number;
}
