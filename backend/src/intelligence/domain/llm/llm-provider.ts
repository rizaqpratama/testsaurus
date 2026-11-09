export const LLM_PROVIDERS = ['openai', 'gemini', 'anthropic'] as const;

export type LlmProviderId = (typeof LLM_PROVIDERS)[number];

export const LLM_MODEL_CARD_KINDS = ['system', 'personal'] as const;
export type LlmModelCardKind = (typeof LLM_MODEL_CARD_KINDS)[number];

export const LLM_PROVIDER_LABELS: Record<LlmProviderId, string> = {
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  anthropic: 'Anthropic',
};

/** Env var holding the platform-wide key for each provider. */
export const LLM_PROVIDER_ENV_KEYS: Record<LlmProviderId, string> = {
  openai: 'OPENAI_API_KEY',
  gemini: 'GOOGLE_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
};

/** One entry in a provider's live model list. Mirrors `LlmModelOption` in @testsaurus/shared. */
export interface LlmModelOption {
  id: string;
  label: string;
}
