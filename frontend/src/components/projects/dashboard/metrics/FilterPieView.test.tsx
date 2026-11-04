import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { DashboardWidget } from '@testsaurus/shared';
import CanonicalWidgetView from '../views/CanonicalWidgetView';

afterEach(cleanup);
const widget = { metricKey: 'test_case_filter_pie', viewKey: 'pie', title: 'Coverage mix', viewConfig: {} } as DashboardWidget;
const data = (counts: number[]) => ({ kind: 'category_series' as const, categories: counts.map((value, index) => ({ key: `s${index}`, label: `Slice ${index}`, value })) });

it('renders names, counts, percentages and total in configured order, retaining zero segments', () => {
  render(<CanonicalWidgetView widget={widget} data={data([30, 70, 0])} projectId={1} />);
  const items = within(screen.getByRole('list', { name: 'Segment counts and percentages' })).getAllByRole('listitem');
  expect(items.map(item => item.textContent)).toEqual(['Slice 03030.0%', 'Slice 17070.0%', 'Slice 200.0%']);
  expect(screen.getByText('100')).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Coverage mix: 100 test cases across segments' })).toBeTruthy();
});

it('shows an empty state with every named zero slice instead of drawing invalid geometry', () => {
  const { container } = render(<CanonicalWidgetView widget={widget} data={data([0, 0])} projectId={1} />);
  expect(screen.getByRole('status').textContent).toContain('No matching test cases');
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getAllByText('0%')).toHaveLength(2);
  expect(container.querySelector('svg')).toBeNull();
});

it('draws one full circle and honors the existing number, percentage and hidden chart values', () => {
  const { container, rerender } = render(<CanonicalWidgetView widget={widget} data={data([15])} projectId={1} />);
  expect(container.querySelector('svg circle[fill]')).toBeTruthy();
  expect(container.querySelector('svg path')).toBeNull();
  expect(container.querySelector('[data-chart-callout]')).toBeNull();
  rerender(<CanonicalWidgetView widget={{ ...widget, viewConfig: { chartLabelMode: 'number' } }} data={data([15])} projectId={1} />);
  expect(container.querySelector('[data-chart-callout] text')?.textContent).toBe('15');
  rerender(<CanonicalWidgetView widget={{ ...widget, viewConfig: { chartLabelMode: 'percentage' } }} data={data([15])} projectId={1} />);
  expect(container.querySelector('[data-chart-callout] text')?.textContent).toBe('100.0%');
});
