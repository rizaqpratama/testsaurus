import { MetricKey, WidgetType } from '@testsaurus/shared';

type CatalogWidget = {
  metric: MetricKey;
  defaultTitle: string;
  widgetType: WidgetType;
  defaultSize: { w: number; h: number };
  supportedWidgetTypes: WidgetType[];
};

type CatalogCategory = {
  key: string;
  label: string;
  widgets: CatalogWidget[];
};

export const widgetCatalog: CatalogCategory[] = [
  {
    key: 'test_inventory',
    label: 'Test Inventory',
    widgets: [
      {
        metric: 'test_case_count',
        defaultTitle: 'Total Test Cases',
        widgetType: 'metric_card',
        defaultSize: { w: 3, h: 2 },
        supportedWidgetTypes: ['metric_card'],
      },
    ],
  },
  {
    key: 'automation',
    label: 'Automation',
    widgets: [
      {
        metric: 'automation_status_distribution',
        defaultTitle: 'Automation Coverage',
        widgetType: 'donut_chart',
        defaultSize: { w: 3, h: 3 },
        supportedWidgetTypes: ['donut_chart', 'bar_chart'],
      },
    ],
  },
  {
    key: 'maintenance',
    label: 'Maintenance',
    widgets: [
      {
        metric: 'unmaintained_test_case_count',
        defaultTitle: 'Unmaintained Test Cases',
        widgetType: 'metric_card',
        defaultSize: { w: 3, h: 2 },
        supportedWidgetTypes: ['metric_card', 'table'],
      },
      {
        metric: 'coverage_gap_count',
        defaultTitle: 'Coverage Gaps',
        widgetType: 'metric_card',
        defaultSize: { w: 3, h: 2 },
        supportedWidgetTypes: ['metric_card'],
      },
    ],
  },
  {
    key: 'sprint_planning',
    label: 'Sprint Planning',
    widgets: [
      {
        metric: 'test_cases_by_module',
        defaultTitle: 'Test Cases by Module',
        widgetType: 'bar_chart',
        defaultSize: { w: 6, h: 4 },
        supportedWidgetTypes: ['bar_chart', 'table'],
      },
      {
        metric: 'upcoming_sprint_impact',
        defaultTitle: 'Upcoming Sprint Impact',
        widgetType: 'table',
        defaultSize: { w: 6, h: 4 },
        supportedWidgetTypes: ['table', 'bar_chart'],
      },
    ],
  },
  {
    key: 'ai_quality',
    label: 'AI Quality',
    widgets: [
      {
        metric: 'top_failed_search_queries',
        defaultTitle: 'Top Failed Search Queries',
        widgetType: 'table',
        defaultSize: { w: 6, h: 4 },
        supportedWidgetTypes: ['table'],
      },
    ],
  },
];