import type {
  DashboardBreakpoint,
  DashboardWidget,
  WidgetLayout,
} from '@testsaurus/shared';
export const columns: Record<DashboardBreakpoint, number> = {
  desktop: 12,
  tablet: 6,
  mobile: 1,
};
export function changeLayout(
  widgets: DashboardWidget[],
  id: string,
  breakpoint: DashboardBreakpoint,
  patch: Partial<WidgetLayout>,
  lockedIds: ReadonlySet<string> = new Set(),
) {
  const changed = widgets.map((w) => {
    if (w.id !== id || lockedIds.has(id)) return w;
    const layout = { ...w.layouts[breakpoint], ...patch };
    layout.w = Math.max(1, Math.min(columns[breakpoint], layout.w));
    layout.h = Math.max(1, Math.min(20, layout.h));
    layout.x = Math.max(0, Math.min(columns[breakpoint] - layout.w, layout.x));
    layout.y = Math.max(0, Math.min(1000, layout.y));
    return { ...w, layouts: { ...w.layouts, [breakpoint]: layout } };
  });
  return settleLayout(changed, id, breakpoint, lockedIds);
}
function settleLayout(
  widgets: DashboardWidget[],
  anchorId: string,
  breakpoint: DashboardBreakpoint,
  lockedIds: ReadonlySet<string>,
) {
  const anchor = widgets.find((w) => w.id === anchorId);
  if (!anchor) return widgets;
  if (lockedIds.has(anchorId)) return widgets;
  const intersects = (a: WidgetLayout, b: WidgetLayout) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const fixed = widgets
    .filter((w) => lockedIds.has(w.id))
    .map((w) => w.layouts[breakpoint]);
  const anchorLayout = { ...anchor.layouts[breakpoint] };
  const findSpace = (layout: WidgetLayout, obstacles: WidgetLayout[]) => {
    let collision: WidgetLayout | undefined;
    while ((collision = obstacles.find((p) => intersects(layout, p))))
      layout.y = collision.y + collision.h;
    if (layout.y > 1000) {
      layout.y = 0;
      while ((collision = obstacles.find((p) => intersects(layout, p))))
        layout.y = collision.y + collision.h;
    }
  };
  findSpace(anchorLayout, fixed);
  const placed = [...fixed, anchorLayout];
  const resolved = new Map<string, WidgetLayout>();
  resolved.set(anchorId, anchorLayout);
  for (const widget of [...widgets]
    .filter((w) => w.id !== anchorId && !lockedIds.has(w.id))
    .sort((a, b) => a.layouts[breakpoint].y - b.layouts[breakpoint].y)) {
    const layout = { ...widget.layouts[breakpoint] };
    findSpace(layout, placed);
    placed.push(layout);
    resolved.set(widget.id, layout);
  }
  return widgets.map((w) =>
    resolved.has(w.id)
      ? { ...w, layouts: { ...w.layouts, [breakpoint]: resolved.get(w.id)! } }
      : w,
  );
}
export function moveWidget(
  widgets: DashboardWidget[],
  id: string,
  breakpoint: DashboardBreakpoint,
  direction: -1 | 1,
) {
  const ordered = [...widgets].sort(
    (a, b) =>
      a.layouts[breakpoint].y - b.layouts[breakpoint].y ||
      a.layouts[breakpoint].x - b.layouts[breakpoint].x,
  );
  const index = ordered.findIndex((w) => w.id === id);
  const other = ordered[index + direction];
  if (!other) return widgets;
  [ordered[index], ordered[index + direction]] = [
    ordered[index + direction],
    ordered[index],
  ];
  const layouts = new Map<string, WidgetLayout>();
  let y = 0;
  for (const widget of ordered) {
    const layout = { ...widget.layouts[breakpoint], x: 0, y };
    layouts.set(widget.id, layout);
    y += layout.h;
  }
  return widgets.map((w) => ({
    ...w,
    layouts: { ...w.layouts, [breakpoint]: layouts.get(w.id)! },
  }));
}
