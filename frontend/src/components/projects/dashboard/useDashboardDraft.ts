'use client';
import { useCallback, useState, type SetStateAction } from 'react';
import type { ProjectDashboardDefinition } from '@testsaurus/shared';

type Draft = ProjectDashboardDefinition | null;
interface History {
  draft: Draft;
  past: ProjectDashboardDefinition[];
  future: ProjectDashboardDefinition[];
  lastEdit: 'name' | null;
}
const empty: History = { draft: null, past: [], future: [], lastEdit: null };

export function useDashboardDraft() {
  const [history, setHistory] = useState<History>(empty);
  const setDraft = useCallback((action: SetStateAction<Draft>) => {
    setHistory((previous) => {
      const draft = typeof action === 'function' ? action(previous.draft) : action;
      if (!draft) return empty;
      if (!previous.draft) return { ...empty, draft };
      if (JSON.stringify(draft) === JSON.stringify(previous.draft)) return previous;
      const nameOnly = draft.name !== previous.draft.name &&
        JSON.stringify({ ...draft, name: '' }) === JSON.stringify({ ...previous.draft, name: '' });
      return {
        draft,
        past: nameOnly && previous.lastEdit === 'name'
          ? previous.past
          : [...previous.past, previous.draft].slice(-50),
        future: [],
        lastEdit: nameOnly ? 'name' : null,
      };
    });
  }, []);
  const undo = useCallback(() => setHistory((previous) => {
    if (!previous.draft || !previous.past.length) return previous;
    return { draft: previous.past[previous.past.length - 1], past: previous.past.slice(0, -1), future: [previous.draft, ...previous.future], lastEdit: null };
  }), []);
  const redo = useCallback(() => setHistory((previous) => {
    if (!previous.draft || !previous.future.length) return previous;
    return { draft: previous.future[0], past: [...previous.past, previous.draft], future: previous.future.slice(1), lastEdit: null };
  }), []);
  const finishNameEdit = useCallback(() => setHistory((previous) => ({ ...previous, lastEdit: null })), []);
  return { draft: history.draft, setDraft, undo, redo, finishNameEdit, canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}
