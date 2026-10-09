'use client';

import { useCallback, useRef } from 'react';
import { useAppStore } from '@/store';
import SplitViewPanel from './SplitViewPanel';

export default function ContentArea({ children }: { children: React.ReactNode }) {
  const { splitView, closeSplitView, setSplitViewWidth } = useAppStore();
  const dividerRef = useRef<HTMLDivElement>(null);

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
      <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
      {splitView.open && splitView.testCaseId !== null && (
        <>
          <div
            ref={dividerRef}
            className="w-1 bg-[var(--border)] hover:bg-[var(--accent)] cursor-col-resize shrink-0 transition-colors"
            onPointerDown={handleDividerPointerDown}
          />
          <SplitViewPanel
            testCaseId={splitView.testCaseId}
            width={splitView.width}
            onClose={closeSplitView}
          />
        </>
      )}
    </div>
  );
}
