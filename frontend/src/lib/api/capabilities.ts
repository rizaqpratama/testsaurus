import { api } from './client';
import type { ApiResponse } from '@/types';

/** Server-wide feature availability, not per-user permissions. */
export interface Capabilities {
  /** Requires GOOGLE_API_KEY and a working pgvector on the backend. */
  semanticSearch: boolean;
}

export const capabilitiesApi = {
  get: () => api.get<ApiResponse<Capabilities>>('/capabilities'),
};
