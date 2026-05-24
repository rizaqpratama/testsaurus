# Phase 5: Tests

## Goal
Add minimum backend tests for metric registry validation, ownership, partial failures, and config validation.

## Steps

### 5.1 Backend Tests
**File:** `backend/src/dashboard/dashboard.service.spec.ts`

Test suites:

**Metric Registry Validation**
```ts
describe('metricRegistry', () => {
  it('rejects invalid metric key', () => {
    expect(getMetricDefinition('invalid_metric' as MetricKey)).toBeUndefined();
  });

  it('rejects unsupported widget type for a metric', () => {
    expect(isWidgetTypeAllowed('test_case_count', 'donut_chart')).toBe(false);
    expect(isWidgetTypeAllowed('automation_status_distribution', 'metric_card')).toBe(false);
  });

  it('accepts valid metric+widget combinations', () => {
    expect(isWidgetTypeAllowed('test_case_count', 'metric_card')).toBe(true);
    expect(isWidgetTypeAllowed('automation_status_distribution', 'donut_chart')).toBe(true);
    expect(isWidgetTypeAllowed('upcoming_sprint_impact', 'table')).toBe(true);
  });

  it('contains all 7 metric keys', () => {
    const keys = getAllMetricKeys();
    expect(keys).toContain('test_case_count');
    expect(keys).toContain('automation_status_distribution');
    expect(keys).toContain('unmaintained_test_case_count');
    expect(keys).toContain('coverage_gap_count');
    expect(keys).toContain('test_cases_by_module');
    expect(keys).toContain('upcoming_sprint_impact');
    expect(keys).toContain('top_failed_search_queries');
    expect(keys).toHaveLength(7);
  });
});
```

**Default Dashboard Creation**
```ts
describe('DashboardService', () => {
  let service: DashboardService;
  let userId: string;

  beforeEach(async () => {
    // Module setup with in-memory SQLite or testcontainers
    // Seed a userId for all tests
    userId = 'test-user-uuid';
  });

  describe('getOrCreateDefaultDashboard', () => {
    it('creates a dashboard with exactly 7 default widgets', async () => {
      const dashboard = await service.getOrCreateDefaultDashboard(userId);
      expect(dashboard.widgets).toHaveLength(7);
    });

    it('sets isDefault=true on newly created dashboard', async () => {
      const dashboard = await service.getOrCreateDefaultDashboard(userId);
      expect(dashboard.isDefault).toBe(true);
    });

    it('returns existing dashboard on subsequent calls', async () => {
      const first = await service.getOrCreateDefaultDashboard(userId);
      const second = await service.getOrCreateDefaultDashboard(userId);
      expect(first.id).toBe(second.id);
    });
  });
});
```

**Widget Data Partial Results**
```ts
describe('fetchWidgetData', () => {
  it('returns partial results when one widget fails', async () => {
    const results = await service.fetchWidgetData(userId, [
      { id: 'w1', widgetType: 'metric_card', config: { metric: 'test_case_count', filters: {} } },
      { id: 'w2', widgetType: 'donut_chart', config: { metric: 'invalid_metric' as MetricKey, filters: {} } },
      { id: 'w3', widgetType: 'metric_card', config: { metric: 'unmaintained_test_case_count', filters: {} } },
    ]);

    expect(Object.keys(results.results)).toHaveLength(2); // w1 and w3 succeed
    expect(results.errors?.['w2']).toBeDefined();
  });

  it('does not throw when metric key is invalid', async () => {
    const results = await service.fetchWidgetData(userId, [
      { id: 'w1', widgetType: 'metric_card', config: { metric: 'invalid_metric' as MetricKey, filters: {} } },
    ]);
    expect(results.errors?.['w1']).toBeDefined();
    expect(results.results['w1']).toBeUndefined();
  });
});
```

**Ownership Enforcement**
```ts
describe('updateDashboard', () => {
  it('throws 403 when updating another user dashboard', async () => {
    const victim = await service.getOrCreateDefaultDashboard('victim-user-id');
    await expect(
      service.updateDashboard('attacker-user-id', {
        dashboardId: victim.id,
        widgets: [],
      })
    ).rejects.toThrow();
  });

  it('allows updating own dashboard', async () => {
    const dashboard = await service.getOrCreateDefaultDashboard(userId);
    const updated = await service.updateDashboard(userId, {
      dashboardId: dashboard.id,
      widgets: dashboard.widgets.map(w => ({ ...w, title: w.title + ' (edited)' })),
    });
    expect(updated.widgets[0].title).toContain('(edited)');
  });
});
```

### 5.2 Run Tests
```bash
npm run test --workspace=backend -- --testPathPattern=dashboard
```

## Verification
- [ ] All 6 new test suites pass
- [ ] No regressions in existing backend tests