'use client';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { DashboardBreakpoint, DashboardWidget } from '@testsaurus/shared';
import { changeLayout, columns } from './layout';
export const GRID_ROW_HEIGHT = 72;
export const GRID_GAP = 16;
const DRAG_THRESHOLD = 6;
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
    event: ReactPointerEvent<HTMLElement>,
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
    let targetKey = JSON.stringify(origin);
    let frame: number | null = null;
    let latest: PointerEvent | null = null;
    let activated = false;
    const pointerStartX = event.clientX;
    const pointerStartY = event.clientY;
    const card = element.closest<HTMLElement>('[data-widget-id]');
    const content = card?.querySelector<HTMLElement>('[data-widget-content]');
    const contentStyle = content?.getAttribute('style');
    const oldUserSelect = document.body.style.userSelect;
    const calculate = (e: PointerEvent) => {
      if (!activated) {
        if (Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY) < DRAG_THRESHOLD) return;
        const bounds = mode === 'resize' ? content?.getBoundingClientRect() : undefined;
        activated = true;
        document.body.style.userSelect = 'none';
        if (content) content.style.pointerEvents = 'none';
        if (content && bounds) {
          content.style.width = `${bounds.width}px`;
          content.style.height = `${bounds.height}px`;
          content.style.flex = 'none';
        }
        if (card) card.style.transitionDuration = '0ms';
        setPreview({ id: widget.id, mode, widgets });
      }
      const rect = gridRef.current?.getBoundingClientRect();
      const pixelsX = e.clientX - (rect?.left ?? 0) - startX;
      const pixelsY = e.clientY - (rect?.top ?? 0) - startY;
      const dx = Math.round(pixelsX / pitch.x);
      const dy = Math.round(pixelsY / pitch.y);
      if (card) {
        if (mode === 'move') {
          const x = Math.max(0, Math.min((columns[breakpoint] - origin.w) * pitch.x, origin.x * pitch.x + pixelsX));
          const y = Math.max(0, Math.min(1000 * pitch.y, origin.y * pitch.y + pixelsY));
          card.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        } else {
          card.style.width = `${Math.max(pitch.x - GRID_GAP, Math.min(width - origin.x * pitch.x, origin.w * pitch.x - GRID_GAP + pixelsX))}px`;
          card.style.height = `${Math.max(GRID_ROW_HEIGHT, Math.min(20 * pitch.y - GRID_GAP, origin.h * pitch.y - GRID_GAP + pixelsY))}px`;
        }
      }
      const patch = mode === 'move'
        ? { ...origin, x: Math.max(0, Math.min(columns[breakpoint] - origin.w, origin.x + dx)), y: Math.max(0, Math.min(1000, origin.y + dy)) }
        : { ...origin, w: Math.max(1, Math.min(columns[breakpoint] - origin.x, origin.w + dx)), h: Math.max(1, Math.min(20, origin.h + dy)) };
      const key = JSON.stringify(patch);
      if (key === targetKey) return;
      targetKey = key;
      next = changeLayout(
        widgets,
        widget.id,
        breakpoint,
        patch,
        lockedIds,
      );
      setPreview({ id: widget.id, mode, widgets: next });
    };
    const clear = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (activated) document.body.style.userSelect = oldUserSelect;
      if (activated && content) {
        if (contentStyle === null || contentStyle === undefined) content.removeAttribute('style');
        else content.setAttribute('style', contentStyle);
      }
      if (activated && card) {
        card.style.transform = `translate3d(${origin.x * pitch.x}px, ${origin.y * pitch.y}px, 0)`;
        card.style.width = `${origin.w * pitch.x - GRID_GAP}px`;
        card.style.height = `${origin.h * pitch.y - GRID_GAP}px`;
        card.style.transitionDuration = '';
      }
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
        latest = e;
        if (frame === null) frame = window.requestAnimationFrame(() => {
          frame = null;
          if (latest) calculate(latest);
        });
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
  };
  return { preview, start };
}
