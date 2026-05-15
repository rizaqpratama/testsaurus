import { useState, useCallback } from 'react';
import type { PanelMode } from '../constants';

export function usePanelLayout() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PanelMode>('float');
  const [view, setView] = useState<'list' | 'chat'>('list');

  const openPanel = useCallback(() => setOpen(true), []);
  const closePanel = useCallback(() => {
    setOpen(false);
    setMode('float');
  }, []);

  return {
    open,
    mode,
    view,
    setMode,
    setView,
    openPanel,
    closePanel,
  };
}
