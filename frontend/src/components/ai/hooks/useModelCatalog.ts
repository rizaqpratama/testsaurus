import { useState, useEffect, useCallback } from 'react';
import { llmModelCardsApi } from '@/lib/api/llm-model-cards';
import { aiChatApi } from '@/lib/api/ai-chat';
import type { LlmModelCardCatalogResponse } from '@/types';
import type { ChatSession } from '@/lib/api/ai-chat';

export interface UseModelCatalogOptions {
  open: boolean;
  view: 'list' | 'chat';
  activeSession: ChatSession | null;
  setActiveSession: React.Dispatch<React.SetStateAction<ChatSession | null>>;
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
}

export function useModelCatalog({ open, view, activeSession, setActiveSession, setSessions }: UseModelCatalogOptions) {
  const [modelCatalog, setModelCatalog] = useState<LlmModelCardCatalogResponse | null>(null);
  const [modelSelectBusy, setModelSelectBusy] = useState(false);

  useEffect(() => {
    if (!open || view !== 'chat') return;
    let cancelled = false;
    llmModelCardsApi
      .getCatalog()
      .then((r) => {
        if (!cancelled) setModelCatalog(r.data);
      })
      .catch(() => {
        if (!cancelled) setModelCatalog(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, view]);

  const handleSessionModelChange = useCallback(
    async (value: string) => {
      if (!activeSession?.id) return;
      const selectedModelCardId = value === '' ? null : Number(value);
      setModelSelectBusy(true);
      try {
        const res = await aiChatApi.patchSession(activeSession.id, { selectedModelCardId });
        setActiveSession(res.data);
        setSessions((prev) => prev.map((s) => (s.id === res.data.id ? { ...s, ...res.data } : s)));
      } catch {
        /* silent */
      } finally {
        setModelSelectBusy(false);
      }
    },
    [activeSession],
  );

  return {
    modelCatalog,
    modelSelectBusy,
    handleSessionModelChange,
  };
}
