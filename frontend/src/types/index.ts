export interface Project {
  id: number;
  name: string;
  slug: string;
  description?: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface Folder {
  id: number;
  name: string;
  description?: string;
  projectId: number;
  parentId: number | null;
  position: number;
  parent?: Folder;
  children: Folder[];
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: number;
  name: string;
  projectId: number;
  color: string;
}

export interface MetadataItem {
  id: number;
  key: string;
  value: string;
}

export type TestCaseStatus = 'draft' | 'active' | 'deprecated';
export type TestCasePriority = 'low' | 'medium' | 'high' | 'critical';

export interface TestCase {
  id: number;
  refId?: string;
  title: string;
  content: string;
  folderId: number;
  projectId: number;
  status: TestCaseStatus;
  priority: TestCasePriority;
  folder?: Folder;
  tags: Tag[];
  metadata: MetadataItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    pages: number;
    timestamp: string;
  };
}

export interface ApiResponse<T> {
  data: T;
  meta: { timestamp: string };
}
