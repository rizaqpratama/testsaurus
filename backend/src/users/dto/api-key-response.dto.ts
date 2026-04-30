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
