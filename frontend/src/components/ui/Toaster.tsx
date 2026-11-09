'use client';

import { useEffect, useState } from 'react';
import { useToastStore, type Toast } from '@/store/toasts';
import Button from './Button';

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useToastStore((state) => state.dismiss);
  const [acting, setActing] = useState(false);

  useEffect(() => {
    if (!toast.durationMs) return;
    const timer = setTimeout(() => dismiss(toast.id), toast.durationMs);
    return () => clearTimeout(timer);
  }, [toast.id, toast.durationMs, dismiss]);

  const runAction = async () => {
    setActing(true);
    try {
      await toast.onAction?.();
    } finally {
      dismiss(toast.id);
    }
  };

  return (
    <div
      role="status"
      data-testid="toast"
      className="pointer-events-auto flex items-center gap-3 rounded-[var(--rounded-md)] border border-[var(--border)] bg-[var(--surface-card)] px-4 py-2.5 text-[var(--body-sm)] text-[var(--ink)] shadow-lg"
    >
      <span>{toast.message}</span>
      {toast.actionLabel && (
        <Button variant="outline" size="sm" onClick={runAction} disabled={acting} data-testid="toast-action">
          {toast.actionLabel}
        </Button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismiss(toast.id)}
        className="text-[var(--muted-foreground)] hover:text-[var(--ink)]"
      >
        ×
      </button>
    </div>
  );
}

export default function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((toast) => <ToastItem key={toast.id} toast={toast} />)}
    </div>
  );
}
