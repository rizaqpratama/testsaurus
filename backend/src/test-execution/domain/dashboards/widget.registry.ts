import { randomUUID } from 'crypto';
import { validateWidgetStructure } from './widget-validation';
import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  DashboardWidget,
  WidgetCatalogEntry,
  WidgetData,
  WidgetResult,
} from '@testsaurus/shared';
import {
  DashboardAccess,
  DashboardAccessPolicy,
} from './dashboard-access.policy';
export interface MetricDefinition {
  catalog: WidgetCatalogEntry;
  /** Opt out of automatic starters without hiding the metric from the catalog. */
  includeInStarter?: boolean;
  validate(config: Record<string, unknown>, projectId: number): Promise<void>;
  evaluate(
    config: Record<string, unknown>,
    projectId: number,
  ): Promise<WidgetData>;
}
/** Providers register here as their metric slice ships. Only completed metric slices register providers. */
@Injectable()
export class WidgetRegistry {
  private readonly definitions = new Map<string, MetricDefinition>();
  constructor(private readonly policy: DashboardAccessPolicy) {}
  register(def: MetricDefinition) {
    if (this.definitions.has(def.catalog.metricKey))
      throw new Error('Duplicate dashboard metric');
    this.definitions.set(def.catalog.metricKey, def);
  }
  starterWidgets(): DashboardWidget[] {
    return [...this.definitions.values()]
      .filter((def) => def.includeInStarter !== false)
      .map(def => ({...JSON.parse(JSON.stringify(def.catalog.defaultWidget)), id:randomUUID()}));
  }
  catalog(a: DashboardAccess) {
    return [...this.definitions.values()]
      .filter((d) => this.policy.permits(a, d.catalog.requiredScopes))
      .map((d) => d.catalog);
  }
  envelope(widgets: unknown): asserts widgets is DashboardWidget[] {
    if (
      !Array.isArray(widgets) ||
      widgets.length > 30 ||
      JSON.stringify(widgets).length > 100_000
    )
      throw new BadRequestException(
        'Invalid widget collection or size limit exceeded',
      );
    const ids = new Set<string>();
    for (const w of widgets) {
      if (
        !w ||
        typeof w.id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          w.id,
        ) ||
        ids.has(w.id)
      )
        throw new BadRequestException('Widget IDs must be unique UUIDs');
      ids.add(w.id);
    }
  }
  structure(w: DashboardWidget) {
    validateWidgetStructure(w);
  }
  async validate(w: DashboardWidget, projectId: number, a: DashboardAccess) {
    this.structure(w);
    const d = this.definitions.get(w.metricKey);
    if (!d) throw new BadRequestException('Metric is unavailable');
    if (!this.policy.permits(a, d.catalog.requiredScopes))
      throw new BadRequestException('Metric is restricted');
    if (
      w.metricVersion !== d.catalog.metricVersion ||
      w.viewVersion !== 1 ||
      !d.catalog.views.includes(w.viewKey)
    )
      throw new BadRequestException('Unsupported metric or view version');
    await d.validate(w.metricConfig, projectId);
  }
  async validateSave(
    widgets: DashboardWidget[],
    previous: DashboardWidget[],
    projectId: number,
    a: DashboardAccess,
  ) {
    this.envelope(widgets);
    for (const w of widgets) {
      this.structure(w);
      const old = previous.find((p) => p.id === w.id);
      const def = this.definitions.get(w.metricKey);
      if (
        old &&
        (!def || !this.policy.permits(a, def.catalog.requiredScopes))
      ) {
        if (JSON.stringify(old) !== JSON.stringify(w))
          throw new BadRequestException(
            'Unavailable or restricted widgets can only be retained unchanged or removed',
          );
      } else await this.validate(w, projectId, a);
    }
  }
  async copy(
    widgets: DashboardWidget[],
    projectId: number,
    a: DashboardAccess,
  ) {
    const permitted: DashboardWidget[] = [];
    for (const w of widgets) {
      const def = this.definitions.get(w.metricKey);
      if (def && this.policy.permits(a, def.catalog.requiredScopes)) {
        await this.validate(w, projectId, a);
        permitted.push(w);
      }
    }
    return permitted;
  }
  async batch(
    widgets: DashboardWidget[],
    projectId: number,
    a: DashboardAccess,
  ) {
    this.envelope(widgets);
    const results: Record<string, WidgetResult> = {};
    const pending = widgets.filter((w) => w.hidden !== true);
    const cache = new Map<string, Promise<WidgetData>>();
    const stable = (value: unknown): string =>
      Array.isArray(value)
        ? '[' + value.map(stable).join(',') + ']'
        : value && typeof value === 'object'
          ? '{' +
            Object.keys(value)
              .sort()
              .map((k) => JSON.stringify(k) + ':' + stable(value[k]))
              .join(',') +
            '}'
          : JSON.stringify(value);
    const worker = async () => {
      while (pending.length) {
        const w = pending.shift()!;
        const d = this.definitions.get(w.metricKey);
        if (!d) {
          results[w.id] = {
            status: 'unavailable',
            code: 'unknown_metric',
            message: 'This metric is currently unavailable.',
          };
          continue;
        }
        if (!this.policy.permits(a, d.catalog.requiredScopes)) {
          results[w.id] = {
            status: 'forbidden',
            code: 'missing_scope',
            message: 'You do not have permission to view this metric.',
          };
          continue;
        }
        try {
          await this.validate(w, projectId, a);
          const key = stable([w.metricKey, w.metricVersion, w.metricConfig]);
          if (!cache.has(key))
            cache.set(key, d.evaluate(w.metricConfig, projectId));
          results[w.id] = {
            status: 'ready',
            data: await cache.get(key)!,
            fetchedAt: new Date().toISOString(),
          };
        } catch {
          results[w.id] = {
            status: 'error',
            code: 'widget_failed',
            message:
              'Unable to load this widget. Check its configuration or retry.',
          };
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(4, pending.length) }, worker),
    );
    return results;
  }
}
