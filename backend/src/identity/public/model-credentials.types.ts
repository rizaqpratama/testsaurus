export type ModelCredentialProvider = 'openai' | 'gemini' | 'anthropic';

/** Security projection supplied by the model-configuration owner, never by an HTTP request. */
export interface ModelCredentialAccess {
  kind: 'system' | 'personal';
  ownerUserId: number | null;
  provider: ModelCredentialProvider;
  enabled: boolean;
  /** Opaque Identity-managed payload, persisted atomically with its configuration row. */
  encryptedSecret: string | null;
}

export interface ModelDiscoveryCredentialOptions {
  apiKey?: string | null;
  modelCardId?: number | null;
  userId: number;
}
