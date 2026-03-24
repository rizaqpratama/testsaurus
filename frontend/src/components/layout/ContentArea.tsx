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
    <div className="flex flex-1 overflow-hidden">
      <main className="flex-1 overflow-y-auto min-w-0">{children}</main>
      {splitView.open && splitView.testCaseId !== null && (
        <>
          <div
            ref={dividerRef}
            className="w-1 bg-gray-200 dark:bg-gray-700 hover:bg-indigo-400 dark:hover:bg-indigo-500 cursor-col-resize shrink-0 transition-colors"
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
