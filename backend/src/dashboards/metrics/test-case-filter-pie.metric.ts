import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import {
  TEST_CASE_AUTOMATION_COVERAGES,
  TEST_CASE_PRIORITIES,
  TEST_CASE_STATUSES,
  type TestCaseFilterPieConfig,
  type WidgetData,
} from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { Scope } from '../../identity/public/scopes';
import { buildSearchSql } from '../../test-management/domain/test-case-search.sql';
import { WidgetRegistry } from '../widget.registry';

function objectWithKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every((key) => keys.includes(key));
}

/** Reject unknown fields, especially project/folder overrides, before save or execution. */
export function parseFilterPieConfig(value: unknown): TestCaseFilterPieConfig {
  const invalid = () => { throw new BadRequestException('Invalid Pie Chart configuration'); };
  if (!objectWithKeys(value, ['segments']) || !Array.isArray(value.segments)
    || value.segments.length < 1 || value.segments.length > 10) return invalid();
  const ids = new Set<string>();
  for (const segment of value.segments) {
    if (!objectWithKeys(segment, ['id', 'label', 'filter'])
      || typeof segment.id !== 'string' || !segment.id.trim() || segment.id !== segment.id.trim()
      || segment.id.length > 80 || ids.has(segment.id)
      || typeof segment.label !== 'string' || !segment.label.trim() || segment.label.length > 80
      || !objectWithKeys(segment.filter, ['q', 'status', 'priority', 'coverage', 'tags', 'metadata'])) return invalid();
    ids.add(segment.id);
    const filter = segment.filter;
    if ('q' in filter && typeof filter.q !== 'string') return invalid();
    for (const [key, allowed] of [
      ['status', TEST_CASE_STATUSES],
      ['priority', TEST_CASE_PRIORITIES],
      ['coverage', TEST_CASE_AUTOMATION_COVERAGES],
      ['tags', null],
    ] as const) {
      if (key in filter && (!Array.isArray(filter[key]) || filter[key].some(
        (item) => typeof item !== 'string' || (allowed !== null && !(allowed as readonly string[]).includes(item)),
      ))) return invalid();
    }
    if ('metadata' in filter && (!Array.isArray(filter.metadata) || filter.metadata.some(
      (item) => !objectWithKeys(item, ['key', 'value']) || typeof item.key !== 'string' || typeof item.value !== 'string',
    ))) return invalid();
  }
  return value as unknown as TestCaseFilterPieConfig;
}

@Injectable()
export class TestCaseFilterPieMetric implements OnModuleInit {
  constructor(private readonly registry: WidgetRegistry, private readonly db: DataSource) {}

  onModuleInit() {
    this.registry.register({
      includeInStarter: false,
      catalog: {
        metricKey: 'test_case_filter_pie', metricVersion: 1, label: 'Pie Chart',
        requiredScopes: [Scope.READ_TEST_CASES], views: ['pie'],
        defaultWidget: {
          metricKey: 'test_case_filter_pie', metricVersion: 1,
          metricConfig: { segments: [{ id: 'all-test-cases', label: 'All test cases', filter: {} }] },
          viewKey: 'pie', viewVersion: 1, viewConfig: {}, title: 'Pie Chart', hidden: false,
          layouts: {
            desktop: { x: 0, y: 0, w: 6, h: 4 },
            tablet: { x: 0, y: 0, w: 6, h: 4 },
            mobile: { x: 0, y: 0, w: 1, h: 4 },
          },
        },
      },
      validate: async (config) => { parseFilterPieConfig(config); },
      evaluate: (config, projectId) => this.evaluate(config, projectId),
    });
  }

  async evaluate(config: Record<string, unknown>, projectId: number): Promise<WidgetData> {
    const { segments } = parseFilterPieConfig(config);
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const categories: Array<{ key: string; label: string; value: number }> = [];
      for (const { id, label, filter } of segments) {
        const { countSql, params } = buildSearchSql({
          projectId, q: filter.q, status: filter.status, priority: filter.priority,
          automationTestCoverage: filter.coverage, tags: filter.tags, metadata: filter.metadata,
        });
        const [row] = await manager.query(countSql, params);
        categories.push({ key: id, label, value: Number(row.total) });
      }
      return { kind: 'category_series', categories };
    });
  }
}
