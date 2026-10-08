import { validateWidgetStructure } from './widget-validation';
import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { DashboardWidget } from '@testsaurus/shared';
export interface DashboardBackup {
  name: string;
  schemaVersion: number;
  widgets: DashboardWidget[];
}
/** Preserve unknown metrics/versions for recovery. Reference maps are explicit; never invent replacement IDs. */
export function restoreDashboardBackup(
  input: DashboardBackup | null,
  maps: {
    folders: Map<number, number>;
    tags: Map<number, number>;
    runs: Map<number, number>;
  },
  warnings: string[],
  starterWidgets: DashboardWidget[] = [],
) {
  if (!input)
    return {
      name: 'Project Default',
      normalizedName: 'project default',
      schemaVersion: 1,
      widgets: starterWidgets.map(w => ({ ...w, id:randomUUID() })),
    };
  if (
    typeof input.name !== 'string' ||
    !input.name.trim() ||
    input.name.trim().length > 80 ||
    !Number.isInteger(input.schemaVersion) ||
    input.schemaVersion < 1 ||
    !Array.isArray(input.widgets) ||
    input.widgets.length > 30 ||
    JSON.stringify(input).length > 100_000
  )
    throw new BadRequestException('Invalid dashboard backup');
  if (input.schemaVersion !== 1)
    warnings.push(
      'Project dashboard schema is unsupported; configuration was preserved for recovery.',
    );
  const remap = (value: unknown, key = ''): unknown => {
    const map =
      key === 'folderId' || key === 'folderIds'
        ? maps.folders
        : key === 'tagId' || key === 'tagIds'
          ? maps.tags
          : key === 'testRunId' || key === 'testRunIds'
            ? maps.runs
            : null;
    if (Array.isArray(value)) return value.map((v) => remap(v, key));
    if (map && typeof value === 'number') {
      const id = map.get(value);
      if (id === undefined)
        warnings.push(
          `Dashboard reference ${key}=${value} is unavailable after restore.`,
        );
      return id ?? null;
    }
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, remap(v, k)]),
      );
    return value;
  };
  const widgets = input.widgets.map((w) => {
    if (!w || typeof w.metricKey !== 'string')
      throw new BadRequestException('Invalid dashboard widget backup');
    if (input.schemaVersion === 1) validateWidgetStructure(w);
    warnings.push(
      `Dashboard metric ${w.metricKey} must be available and authorized before it can display data.`,
    );
    return {
      ...w,
      id: randomUUID(),
      metricConfig: remap(w.metricConfig) as Record<string, unknown>,
    };
  });
  return {
    name: input.name.trim(),
    normalizedName: input.name.trim().toLowerCase(),
    schemaVersion: input.schemaVersion,
    widgets,
  };
}
