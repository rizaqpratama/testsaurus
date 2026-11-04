export interface CatalogCaseCreateInput {
  title: string;
  content?: string;
  description?: string;
  status?: string;
  priority?: string;
  automationTestCoverage?: string;
  isEmbedded?: boolean;
  metadata?: Array<{ key: string; value: string }>;
  tagIds?: number[];
}
export interface CatalogCaseUpdateInput extends Partial<CatalogCaseCreateInput> { folderId?: number; }
export interface CatalogCaseSearchInput {
  q?: string;
  tcRef?: string;
  projectId?: number;
  folderId?: number;
  status?: string[];
  priority?: string[];
  automationTestCoverage?: string[];
  tags?: string[];
  metadata?: Array<{ key: string; value: string }>;
  isEmbedded?: boolean;
  sortBy?: 'sequence' | 'title' | 'status' | 'priority' | 'coverage';
  sortDir?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface CatalogCaseActor { id: number | null; sub: string | null; }
export interface RunnableCatalogCase { id: number; refId: string; title: string; content: string; }
