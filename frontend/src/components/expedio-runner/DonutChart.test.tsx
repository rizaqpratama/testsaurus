import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import DonutChart from './DonutChart';

const mockRender = vi.fn();
const mockDestroy = vi.fn();
const MockApexCharts = vi.fn().mockImplementation(() => ({
  render: mockRender,
  destroy: mockDestroy,
}));

vi.mock('apexcharts', () => ({
  default: MockApexCharts,
}));

beforeEach(() => {
  vi.useFakeTimers();
  MockApexCharts.mockClear();
  mockRender.mockClear();
  mockDestroy.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('DonutChart', () => {
  it('renders the Test Summary heading', () => {
    render(<DonutChart passed={5} failed={2} notExecuted={3} total={10} />);
    expect(screen.getByText('Test Summary')).toBeTruthy();
  });

  it('renders the total count', () => {
    render(<DonutChart passed={5} failed={2} notExecuted={3} total={10} />);
    expect(screen.getByText('Total: 10')).toBeTruthy();
  });

  it('renders the chart container', () => {
    render(<DonutChart passed={5} failed={2} notExecuted={3} total={10} />);
    const container = document.querySelector('.min-h-\\[280px\\]');
    expect(container).toBeTruthy();
  });

  it('renders with zero total', () => {
    render(<DonutChart passed={0} failed={0} notExecuted={0} total={0} />);
    expect(screen.getByText('Total: 0')).toBeTruthy();
  });

  it('initializes apexcharts after delay', async () => {
    render(<DonutChart passed={5} failed={2} notExecuted={3} total={10} />);
    vi.advanceTimersByTime(100);
    await vi.waitFor(() => {
      expect(MockApexCharts).toHaveBeenCalled();
    });
  });

  it('passes correct series data to apexcharts when total > 0', async () => {
    render(<DonutChart passed={10} failed={5} notExecuted={3} total={18} />);
    vi.advanceTimersByTime(100);
    await vi.waitFor(() => {
      expect(MockApexCharts).toHaveBeenCalledTimes(1);
      const options = MockApexCharts.mock.calls[0][1];
      expect(options.series).toEqual([10, 5, 3]);
      expect(options.labels).toEqual(['Passed', 'Failed', 'Not Executed']);
    });
  });

  it('passes fallback data to apexcharts when total is 0', async () => {
    render(<DonutChart passed={0} failed={0} notExecuted={0} total={0} />);
    vi.advanceTimersByTime(100);
    await vi.waitFor(() => {
      expect(MockApexCharts).toHaveBeenCalledTimes(1);
      const options = MockApexCharts.mock.calls[0][1];
      expect(options.series).toEqual([1]);
      expect(options.labels).toEqual(['No Data']);
    });
  });
});