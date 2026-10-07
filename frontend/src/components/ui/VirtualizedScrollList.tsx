'use client';

import { useRef, type CSSProperties, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';

export interface VirtualizedScrollListProps {
  count: number;
  estimateSize?: number | ((index: number) => number);
  overscan?: number;
  className?: string;
  testId?: string;
  virtualListTestId?: string;
  getItemKey?: (index: number) => string | number;
  renderRow: (index: number, style: CSSProperties) => ReactNode;
}

export default function VirtualizedScrollList({
  count,
  estimateSize = 56,
  overscan = 12,
  className,
  testId,
  virtualListTestId,
  getItemKey,
  renderRow,
}: VirtualizedScrollListProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => parentRef.current,
    estimateSize: typeof estimateSize === 'function'
      ? (index) => estimateSize(index)
      : () => estimateSize,
    overscan,
    getItemKey: getItemKey ? (index) => getItemKey(index) : undefined,
  });

  if (count === 0) {
    return null;
  }

  return (
    <div
      ref={parentRef}
      className={className}
      data-testid={testId}
    >
      <div
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
        data-testid={virtualListTestId}
      >
        {virtualizer.getVirtualItems().map((virtualRow) => (
          <div
            key={virtualRow.key}
            className="absolute left-0 top-0 w-full"
            style={{
              height: `${virtualRow.size}px`,
              transform: `translateY(${virtualRow.start}px)`,
            }}
          >
            {renderRow(virtualRow.index, { height: virtualRow.size })}
          </div>
        ))}
      </div>
    </div>
  );
}
