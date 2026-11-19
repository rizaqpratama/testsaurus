import { ApiKey } from './api-key.entity';
export class ApiKeyResponseDto {
  id: number;
  keyPrefix: string;
  name: string;
  scopes: string[];
  projectIds: number[] | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export function apiKeyResponse(k: ApiKey): ApiKeyResponseDto {
    return {
      id: k.id,
      keyPrefix: k.keyPrefix,
      name: k.name,
      scopes: k.scopes,
      projectIds: k.projectIds,
      expiresAt: k.expiresAt?.toISOString() ?? null,
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
    };
  }
