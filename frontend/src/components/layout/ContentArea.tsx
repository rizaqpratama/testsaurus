'use client';

import { useCallback, useLayoutEffect, useRef } from 'react';
import { useAppStore } from '@/store';
import SplitViewPanel from './SplitViewPanel';

export default function ContentArea({ children }: { children: React.ReactNode }) {
  const { splitView, closeSplitView, setSplitViewWidth } = useAppStore();
  const dividerRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useLayoutEffect(() => {
    const isOpen = splitView.open && splitView.testCaseId !== null;
    if (isOpen) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && !panelRef.current?.contains(active)) returnFocusRef.current = active;
      panelRef.current?.querySelector<HTMLButtonElement>('[data-split-view-close]')?.focus({ preventScroll: true });
    } else if (wasOpenRef.current) {
      const target = returnFocusRef.current?.isConnected ? returnFocusRef.current
        : mainRef.current?.querySelector<HTMLElement>('input[type="search"], input[aria-label="Search test cases"]')
          ?? mainRef.current?.querySelector<HTMLElement>('a, button') ?? mainRef.current;
      target?.focus({ preventScroll: true });
      returnFocusRef.current = null;
    }
    wasOpenRef.current = isOpen;
  }, [splitView.open, splitView.testCaseId]);

  const handleDividerPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startWidth = splitView.width;

      const onMove = (ev: PointerEvent) => {
        const delta = startX - ev.clientX;
        const newWidth = Math.max(280, Math.min(800, startWidth + delta));
        setSplitViewWidth(newWidth);
      };

      const onUp = () => {
        e.currentTarget.removeEventListener('pointermove', onMove);
        e.currentTarget.removeEventListener('pointerup', onUp);
      };

      e.currentTarget.addEventListener('pointermove', onMove);
      e.currentTarget.addEventListener('pointerup', onUp);
    },
    [splitView.width, setSplitViewWidth],
  );

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* Keep hidden, absolutely positioned form controls inside this scroll container. */}
      <main ref={mainRef} tabIndex={-1} className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
      {splitView.open && splitView.testCaseId !== null && (
        <>
          <div
            ref={dividerRef}
            className="w-1 bg-[var(--border)] hover:bg-[var(--accent)] cursor-col-resize shrink-0 transition-colors"
            onPointerDown={handleDividerPointerDown}
          />
          <div ref={panelRef} className="flex min-h-0 shrink-0">
            <SplitViewPanel
              testCaseId={splitView.testCaseId}
              projectId={splitView.projectId}
              refreshVersion={splitView.refreshVersion}
              width={splitView.width}
              onClose={closeSplitView}
            />
          </div>
        </>
      )}
    </div>
  );
}
