'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { llmModelCardsApi } from '@/lib/api/llm-model-cards';
import type { LlmModelOption, LlmProviderId } from '@/types';

const DEBOUNCE_MS = 500;
/** Matches the backend DTO's @MinLength(8) — below this the request would 400. */
const MIN_KEY_LENGTH = 8;

export interface UseProviderModelsOptions {
  provider: LlmProviderId;
  /** A key being typed into the form. Ignored until it is long enough to be real. */
  apiKey?: string;
  /**
   * When false, the hook waits for a usable `apiKey` instead of asking the server
   * to fall back to its env key. Personal BYOK cards set this; admin cards don't.
   */
  allowEnvFallback?: boolean;
}

export interface UseProviderModels {
  models: LlmModelOption[];
  loading: boolean;
  error: string | null;
  /** True when the hook is idle because it has nothing to authenticate with. */
  awaitingKey: boolean;
  reload: () => void;
}

/**
 * Fetches the provider's live model list for the picker.
 *
 * Debounced on (provider, apiKey) and aborts the in-flight request when either
 * changes, so typing a key doesn't fire one request per keystroke.
 */
export function useProviderModels({
  provider,
  apiKey,
  allowEnvFallback = false,
}: UseProviderModelsOptions): UseProviderModels {
  const [models, setModels] = useState<LlmModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const usableKey = (apiKey ?? '').trim();
  const hasKey = usableKey.length >= MIN_KEY_LENGTH;
  const awaitingKey = !hasKey && !allowEnvFallback;

  // Tracks the latest request so a slow earlier response can't overwrite a newer one.
  const requestIdRef = useRef(0);

  const reload = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (awaitingKey) {
      setModels([]);
      setError(null);
      setLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    let cancelled = false;

    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);

      llmModelCardsApi
        .listProviderModels({ provider, ...(hasKey ? { apiKey: usableKey } : {}) })
        .then((res) => {
          if (cancelled || requestId !== requestIdRef.current) return;
          setModels(res.data);
        })
        .catch((e: unknown) => {
          if (cancelled || requestId !== requestIdRef.current) return;
          setModels([]);
          setError(e instanceof Error ? e.message : 'Could not load models for this provider');
        })
        .finally(() => {
          if (cancelled || requestId !== requestIdRef.current) return;
          setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [provider, usableKey, hasKey, awaitingKey, reloadToken]);

  return { models, loading, error, awaitingKey, reload };
}
