import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NumberValue, NumericSeries } from './NumericViews';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('NumericSeries sizing', () => {
  it('shows the selected count or percentage on a point', () => {
    const props = {
      points: [{ at: '2026-10-02T00:00:00Z', value: 25, count: 2, percentage: 25 }],
      from: '2026-10-01T00:00:00Z',
      to: '2026-10-03T00:00:00Z',
      variant: 'bar' as const,
      domain: [0, 100] as [number, number],
    };
    const { rerender } = render(<NumericSeries {...props} labelMode="number" />);
    expect(screen.getByText('2')).toBeTruthy();
    rerender(<NumericSeries {...props} labelMode="percentage" />);
    expect(screen.getByText('25.0%')).toBeTruthy();
    rerender(<NumericSeries {...props} labelMode="none" />);
    expect(screen.queryByText('25.0%')).toBeNull();
  });

  it('avoids overlapping labels while exposing every value on keyboard focus', () => {
    render(<NumericSeries points={[
      { at: '2026-10-02T00:00:00Z', value: 25.1 },
      { at: '2026-10-02T00:00:01Z', value: 25.2 },
    ]} from="2026-10-01T00:00:00Z" to="2026-10-03T00:00:00Z" variant="line" unit="%" domain={[0, 100]} labelMode="percentage" />);
    expect(screen.getByText('25.1%')).toBeTruthy();
    expect(screen.queryByText('25.2%')).toBeNull();
    fireEvent.focus(screen.getByRole('img', { name: '2026-10-02T00:00:01Z: 25.2%' }));
    expect(screen.getByText('25.2%')).toBeTruthy();
    expect(screen.getByText('2026-10-02 UTC')).toBeTruthy();
  });

  it('reflows chart coordinates when the widget changes size', () => {
    let update: () => void = () => {};
    let width = 480;
    let height = 180;
    vi.spyOn(SVGSVGElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ width, height }) as DOMRect,
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          update = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(
      <div className="h-full">
        <NumericSeries
          points={[{ at: '2026-10-02T00:00:00Z', value: 50 }]}
          from="2026-10-01T00:00:00Z"
          to="2026-10-03T00:00:00Z"
          variant="line"
          domain={[0, 100]}
        />
      </div>,
    );
    const chart = screen.getByRole('group', { name: /Line chart/ });
    expect(chart.getAttribute('viewBox')).toBe('0 0 480 180');
    const point = chart.querySelector('circle')!;
    const originalX = point.getAttribute('cx');
    width = 240;
    height = 120;
    act(() => update());
    expect(chart.getAttribute('viewBox')).toBe('0 0 240 120');
    expect(point.getAttribute('cx')).not.toBe(originalX);
  });
});

describe('NumberValue sizing', () => {
  it('grows and shrinks the value with the available card space', () => {
    let update: () => void = () => {};
    let width = 100;
    let height = 60;
    vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ width, height }) as DOMRect,
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          update = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<NumberValue value={42} unit="%" />);
    const value = screen.getByText('42.0%');
    const small = parseInt(value.style.fontSize);
    width = 500;
    height = 220;
    act(() => update());
    expect(parseInt(value.style.fontSize)).toBeGreaterThan(small);
  });
});
