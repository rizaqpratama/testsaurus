export interface CatalogHealthSource { id: number; refId: string; title: string; content: string; }
export interface CatalogReviewCandidate { id: number; projectId: number; refId: string; title: string; automationTestCoverage: string; }
export interface CatalogReviewFilter { q?: string; status?: string[]; priority?: string[]; automationTestCoverage?: string[]; tags?: string[]; metadata?: Array<{ key: string; value: string }>; }
