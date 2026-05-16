export const LLM_PROVIDERS = [
  'openai',
  'gemini',
  'anthropic',
  'minimax',
  'glm',
  'ollama',
] as const;

export type LlmProviderId = (typeof LLM_PROVIDERS)[number];

export const LLM_MODEL_CARD_KINDS = ['system', 'personal'] as const;
export type LlmModelCardKind = (typeof LLM_MODEL_CARD_KINDS)[number];

export const GLM_API_MODES = ['zhipu', 'openai_compatible'] as const;
export type GlmApiMode = (typeof GLM_API_MODES)[number];
