import { LlmModelCard } from './llm-model-card.entity';

type UnknownRecord = Record<string, unknown>;

const SECRET_KEY_PATTERN = /(api[-_]?key|authorization|token|secret|password|cookie|set-cookie)/i;

function toRecord(value: unknown): UnknownRecord | null {
  return typeof value === 'object' && value !== null ? (value as UnknownRecord) : null;
}

function redactString(value: string): string {
  if (value.length <= 8) return '[REDACTED]';
  return `${value.slice(0, 4)}...[REDACTED]...${value.slice(-2)}`;
}

function sanitizeValue(value: unknown, keyHint?: string): unknown {
  if (typeof value === 'string') {
    if (SECRET_KEY_PATTERN.test(keyHint ?? '')) return redactString(value);
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }
  const rec = toRecord(value);
  if (!rec) return value;

  const out: UnknownRecord = {};
  for (const [k, v] of Object.entries(rec)) {
    if (SECRET_KEY_PATTERN.test(k)) {
      out[k] = typeof v === 'string' ? redactString(v) : '[REDACTED]';
      continue;
    }
    out[k] = sanitizeValue(v, k);
  }
  return out;
}

export interface LlmErrorSummary {
  name?: string;
  message: string;
  code?: string;
  status?: number;
  statusText?: string;
  url?: string;
  providerBody?: unknown;
  rawError?: unknown;
}

export function summarizeLlmError(error: unknown): LlmErrorSummary {
  const e = toRecord(error) ?? {};
  const response = toRecord(e.response);

  const status = typeof response?.status === 'number' ? response.status : undefined;
  const statusText = typeof response?.statusText === 'string' ? response.statusText : undefined;

  const providerBody = sanitizeValue(response?.data ?? e.body ?? e.error ?? undefined);

  const message = typeof e.message === 'string' ? e.message : 'Unknown LLM error';

  return {
    name: typeof e.name === 'string' ? e.name : undefined,
    message,
    code: typeof e.code === 'string' ? e.code : undefined,
    status,
    statusText,
    url: typeof e.url === 'string' ? e.url : undefined,
    providerBody,
    rawError: sanitizeValue({
      type: e.type,
      cause: toRecord(e.cause) ? sanitizeValue(e.cause) : e.cause,
      details: toRecord(e.details) ? sanitizeValue(e.details) : e.details,
    }),
  };
}

export function llmContext(card?: Pick<LlmModelCard, 'provider' | 'model' | 'baseUrl'> | null): UnknownRecord {
  if (!card) return { provider: 'fallback' };
  return {
    provider: card.provider,
    model: card.model,
    baseUrl: card.baseUrl ?? null,
  };
}
