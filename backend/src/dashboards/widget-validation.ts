import { BadRequestException } from '@nestjs/common';
import type { DashboardWidget } from '@testsaurus/shared';
export function validateWidgetStructure(w: DashboardWidget) {
  const object = (v: unknown) =>
    !!v && typeof v === 'object' && !Array.isArray(v);
  if (
    typeof w.title !== 'string' ||
    w.title.length > 120 ||
    typeof w.hidden !== 'boolean' ||
    typeof w.metricKey !== 'string' ||
    w.metricKey.length > 100 ||
    !Number.isInteger(w.metricVersion) ||
    w.metricVersion < 1 ||
    !Number.isInteger(w.viewVersion) ||
    w.viewVersion < 1 ||
    !object(w.metricConfig) ||
    !object(w.viewConfig) ||
    !['number', 'pie', 'donut', 'bar', 'table', 'line'].includes(w.viewKey)
  )
    throw new BadRequestException('Invalid widget configuration');
  for (const [bp, columns] of Object.entries({
    desktop: 12,
    tablet: 6,
    mobile: 1,
  })) {
    const l = w.layouts?.[bp];
    if (
      !l ||
      ![l.x, l.y, l.w, l.h].every(Number.isInteger) ||
      l.x < 0 ||
      l.y < 0 ||
      l.y > 1000 ||
      l.w < 1 ||
      l.h < 1 ||
      l.h > 20 ||
      l.x + l.w > columns
    )
      throw new BadRequestException('Invalid responsive widget layout');
  }
}
