import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import DistributionChart from './DistributionChart';

afterEach(cleanup);
it('keeps values for tiny slices readable and separated outside the diagram', () => {
  const segments = [996, 1, 1, 1, 1].map((count, index) => ({ key: String(index), label: `Category ${index}`, count, color: 'var(--chart-2)' }));
  const { container, rerender } = render(<DistributionChart segments={segments} donut={false} labelMode="percentage" ariaLabel="Categories" />);
  expect(screen.getAllByText('0.1%')).toHaveLength(4);
  const boxes = [...container.querySelectorAll('[data-chart-callout] rect')];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    const ax = Number(a.getAttribute('x')), ay = Number(a.getAttribute('y'));
    const bx = Number(b.getAttribute('x')), by = Number(b.getAttribute('y'));
    expect(ax + Number(a.getAttribute('width')) <= bx || bx + Number(b.getAttribute('width')) <= ax || Math.abs(ay - by) >= 24).toBe(true);
  }
  rerender(<DistributionChart segments={segments} donut labelMode="number" ariaLabel="Categories" />);
  expect(screen.getAllByText('1')).toHaveLength(4);
  expect(screen.getByText('1,000')).toBeTruthy();
  rerender(<DistributionChart segments={segments} donut labelMode="none" ariaLabel="Categories" />);
  expect(container.querySelector('[data-chart-callout]')).toBeNull();
});
