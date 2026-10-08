import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import WidgetGrid from './WidgetGrid';
const fixture = (id: string, x = 0) =>
  ({
    id,
    metricKey: 'fixture',
    metricVersion: 1,
    metricConfig: {},
    viewKey: 'number',
    viewVersion: 1,
    viewConfig: {},
    title: id,
    hidden: false,
    layouts: {
      desktop: { x, y: 0, w: 4, h: 2 },
      tablet: { x: 0, y: 0, w: 3, h: 2 },
      mobile: { x: 0, y: 0, w: 1, h: 2 },
    },
  }) as any;
const catalog = [
  { metricKey: 'fixture', views: ['number'], label: 'Fixture' },
] as any;
const change = vi.fn();
const mount = (widgets = [fixture('A')], editing = true) =>
  render(
    <WidgetGrid
      widgets={widgets}
      editing={editing}
      projectId={1}
      catalog={catalog}
      results={{}}
      loading={false}
      onChange={change}
      onRetry={() => {}}
    />,
  );
const event = (x: number, y: number) => ({
  pointerId: 1,
  isPrimary: true,
  button: 0,
  clientX: x,
  clientY: y,
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 1200,
    height: 336,
    left: 0,
    top: 0,
    right: 1200,
    bottom: 336,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
describe('Mouse grid editing', () => {
  it('previews snapped movement and commits only on release', () => {
    mount();
    const card = screen.getByRole('region', { name: 'A' });
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Move A' }),
      event(100, 100),
    );
    fireEvent.pointerMove(window, event(202, 188));
    expect(card.style.gridColumn).toBe('2 / span 4');
    expect(card.style.gridRow).toBe('2 / span 2');
    expect(change).not.toHaveBeenCalled();
    fireEvent.pointerUp(window, event(202, 188));
    expect(change).toHaveBeenCalledTimes(1);
    expect(change.mock.calls[0][0][0].layouts.desktop).toEqual({
      x: 1,
      y: 1,
      w: 4,
      h: 2,
    });
    expect(change.mock.calls[0][0][0].layouts.tablet.x).toBe(0);
  });
  it('resizes by grid blocks and shifts colliding editable widgets without overlap', () => {
    const second = fixture('B');
    second.layouts.desktop.y = 2;
    mount([fixture('A'), second]);
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Resize A' }),
      event(100, 100),
    );
    fireEvent.pointerMove(window, event(202, 276));
    expect(screen.getByRole('region', { name: 'A' }).style.gridRow).toBe(
      '1 / span 4',
    );
    expect(screen.getByRole('region', { name: 'B' }).style.gridRow).toBe(
      '5 / span 2',
    );
    fireEvent.pointerUp(window, event(202, 276));
    expect(change.mock.calls[0][0][0].layouts.desktop).toEqual({
      x: 0,
      y: 0,
      w: 5,
      h: 4,
    });
    expect(screen.getByTestId('widget-grid').style.gridAutoRows).toBe('72px');
  });
  it('rolls back previews on Escape or pointer cancellation', () => {
    mount();
    const handle = screen.getByRole('button', { name: 'Move A' });
    fireEvent.pointerDown(handle, event(100, 100));
    fireEvent.pointerMove(window, event(202, 188));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('region', { name: 'A' }).style.gridColumn).toBe(
      '1 / span 4',
    );
    expect(change).not.toHaveBeenCalled();
    fireEvent.pointerDown(handle, event(100, 100));
    fireEvent.pointerMove(window, event(202, 188));
    fireEvent.pointerCancel(window, event(202, 188));
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'A' }).style.gridRow).toBe(
      '1 / span 2',
    );
  });
  it('keeps restricted widgets fixed and exposes no handles outside Edit mode', () => {
    const locked = { ...fixture('B', 4), metricKey: 'restricted' };
    const view = mount([fixture('A'), locked]);
    expect(screen.queryByRole('button', { name: 'Move B' })).toBeNull();
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Move A' }),
      event(100, 100),
    );
    fireEvent.pointerUp(window, event(506, 100));
    expect(change.mock.calls[0][0][1]).toEqual(locked);
    expect(change.mock.calls[0][0][0].layouts.desktop.y).toBe(2);
    view.unmount();
    mount([fixture('A')], false);
    expect(screen.queryByRole('button', { name: 'Move A' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Resize A' })).toBeNull();
  });
});
