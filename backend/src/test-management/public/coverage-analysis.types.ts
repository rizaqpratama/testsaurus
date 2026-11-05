export interface CatalogCoverageAnalysisInput {
  projectId: number; query: string; folderId?: number; tagIds?: number[];
}
export interface CatalogCoverageAnalysisEvidence {
  population?: Array<{ category: string; count: number }>;
  references: Array<{ id: number; refId: string; title: string }>;
}
