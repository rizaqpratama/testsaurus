'use client';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { DashboardBreakpoint, DashboardWidget } from '@testsaurus/shared';
import { changeLayout, columns } from './layout';
export const GRID_ROW_HEIGHT = 72;
export const GRID_GAP = 16;
export function gridPitch(width: number, breakpoint: DashboardBreakpoint) {
  return {
    x: (width + GRID_GAP) / columns[breakpoint],
    y: GRID_ROW_HEIGHT + GRID_GAP,
  };
}
export function useGridInteraction({
  widgets,
  breakpoint,
  editing,
  width,
  gridRef,
  lockedIds,
  onChange,
}: {
  widgets: DashboardWidget[];
  breakpoint: DashboardBreakpoint;
  editing: boolean;
  width: number;
  gridRef: RefObject<HTMLDivElement | null>;
  lockedIds: ReadonlySet<string>;
  onChange: (widgets: DashboardWidget[]) => void;
}) {
  const [preview, setPreview] = useState<{
    id: string;
    mode: 'move' | 'resize';
    widgets: DashboardWidget[];
  } | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lockedKey = JSON.stringify([...lockedIds].sort());
  useEffect(() => {
    cleanup.current?.();
  }, [widgets, breakpoint, editing, width, lockedKey]);
  useEffect(() => () => cleanup.current?.(), []);
  const start = (
    event: ReactPointerEvent<HTMLButtonElement>,
    widget: DashboardWidget,
    mode: 'move' | 'resize',
  ) => {
    if (
      !editing ||
      lockedIds.has(widget.id) ||
      event.button !== 0 ||
      event.isPrimary === false
    )
      return;
    event.preventDefault();
    cleanup.current?.();
    const element = event.currentTarget,
      pointerId = event.pointerId;
    const origin = widget.layouts[breakpoint];
    const pitch = gridPitch(width, breakpoint);
    const originRect = gridRef.current?.getBoundingClientRect();
    const startX = event.clientX - (originRect?.left ?? 0),
      startY = event.clientY - (originRect?.top ?? 0);
    let next = widgets;
    const calculate = (e: PointerEvent) => {
      const rect = gridRef.current?.getBoundingClientRect();
      const dx = Math.round((e.clientX - (rect?.left ?? 0) - startX) / pitch.x);
      const dy = Math.round((e.clientY - (rect?.top ?? 0) - startY) / pitch.y);
      next = changeLayout(
        widgets,
        widget.id,
        breakpoint,
        mode === 'move'
          ? { x: origin.x + dx, y: origin.y + dy }
          : {
              w: Math.min(columns[breakpoint] - origin.x, origin.w + dx),
              h: origin.h + dy,
            },
        lockedIds,
      );
      setPreview({ id: widget.id, mode, widgets: next });
    };
    const clear = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      element.removeEventListener('lostpointercapture', cancel);
      try {
        element.releasePointerCapture?.(pointerId);
      } catch {
        /* The browser may have already released capture. */
      }
      cleanup.current = null;
      setPreview(null);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId === pointerId) {
        e.preventDefault();
        calculate(e);
      }
    };
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      calculate(e);
      clear();
      if (JSON.stringify(next) !== JSON.stringify(widgets))
        onChangeRef.current(next);
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) clear();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        clear();
      }
    };
    cleanup.current = clear;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    element.addEventListener('lostpointercapture', cancel);
    element.setPointerCapture?.(pointerId);
    setPreview({ id: widget.id, mode, widgets });
  };
  return { preview, start };
}
