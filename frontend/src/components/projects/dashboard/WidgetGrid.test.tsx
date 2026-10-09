import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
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
let frames = new Map<number, FrameRequestCallback>();
const flushFrames = () => act(() => {
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach((callback) => callback(0));
});
const movePointer = (x: number, y: number) => {
  fireEvent.pointerMove(window, event(x, y));
  flushFrames();
};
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
  frames = new Map();
  let frameId = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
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
  vi.unstubAllGlobals();
});
describe('Mouse grid editing', () => {
  it('drags from the header after the movement threshold and ignores clicks or slight movement', () => {
    mount();
    const card = screen.getByRole('region', { name: 'A' });
    const header = screen.getByRole('heading', { name: 'A' }).parentElement!;
    fireEvent.pointerDown(header, event(100, 100));
    movePointer(103, 104);
    expect(screen.queryByTestId('widget-drop-placeholder')).toBeNull();
    expect(card.style.transform).toBe('translate3d(0px, 0px, 0)');
    fireEvent.pointerUp(window, event(103, 104));
    expect(change).not.toHaveBeenCalled();
    fireEvent.pointerDown(header, event(100, 100));
    movePointer(100, 120);
    expect(card.style.transform).toBe('translate3d(0px, 20px, 0)');
    expect(screen.getByTestId('widget-drop-placeholder')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(card.style.transform).toBe('translate3d(0px, 0px, 0)');
  });
  it('keeps Configure independent from the draggable header', () => {
    mount();
    const configure = screen.getByRole('button', { name: 'Configure A' });
    fireEvent.pointerDown(configure, event(100, 100));
    movePointer(100, 200);
    expect(screen.queryByTestId('widget-drop-placeholder')).toBeNull();
    fireEvent.click(configure);
    expect(screen.getByRole('dialog', { name: 'Widget settings' })).toBeTruthy();
    expect(change).not.toHaveBeenCalled();
  });
  it('moves continuously with a snapped placeholder and commits only on release', () => {
    mount();
    const card = screen.getByRole('region', { name: 'A' });
    fireEvent.pointerDown(
      screen.getByRole('heading', { name: 'A' }).parentElement!,
      event(100, 100),
    );
    movePointer(202, 188);
    expect(card.style.transform).toBe('translate3d(102px, 88px, 0)');
    expect(parseFloat(screen.getByTestId('widget-drop-placeholder').style.left)).toBeCloseTo(101.333);
    expect(screen.getByTestId('widget-drop-placeholder').style.top).toBe('88px');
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
    movePointer(202, 276);
    expect(screen.getByRole('region', { name: 'A' }).style.transform).toBe('translate3d(0px, 0px, 0)');
    expect(screen.getByRole('region', { name: 'A' }).style.height).toBe('336px');
    expect(screen.getByTestId('widget-drop-placeholder').style.height).toBe('336px');
    expect(screen.getByRole('region', { name: 'B' }).style.transform).toBe('translate3d(0px, 352px, 0)');
    expect(screen.getByTestId('widget-grid').style.height).toBe('512px');
    fireEvent.pointerUp(window, event(202, 276));
    expect(change.mock.calls[0][0][0].layouts.desktop).toEqual({
      x: 0,
      y: 0,
      w: 5,
      h: 4,
    });
  });
  it('rolls back previews on Escape or pointer cancellation', () => {
    mount();
    const handle = screen.getByRole('heading', { name: 'A' }).parentElement!;
    fireEvent.pointerDown(handle, event(100, 100));
    movePointer(202, 188);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('region', { name: 'A' }).style.transform).toBe('translate3d(0px, 0px, 0)');
    expect(change).not.toHaveBeenCalled();
    fireEvent.pointerDown(handle, event(100, 100));
    movePointer(202, 188);
    fireEvent.pointerCancel(window, event(202, 188));
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'A' }).style.transform).toBe('translate3d(0px, 0px, 0)');
  });
  it('batches pixel previews per frame and keeps the snapped target stable within a cell', () => {
    mount();
    const card = screen.getByRole('region', { name: 'A' });
    fireEvent.pointerDown(screen.getByRole('heading', { name: 'A' }).parentElement!, event(100, 100));
    fireEvent.pointerMove(window, event(110, 110));
    fireEvent.pointerMove(window, event(120, 120));
    expect(frames.size).toBe(1);
    flushFrames();
    expect(card.style.transform).toBe('translate3d(20px, 20px, 0)');
    expect(screen.getByTestId('widget-drop-placeholder').style.top).toBe('0px');
    movePointer(130, 130);
    expect(card.style.transform).toBe('translate3d(30px, 30px, 0)');
    expect(screen.getByTestId('widget-drop-placeholder').style.top).toBe('0px');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(card.style.transform).toBe('translate3d(0px, 0px, 0)');
    expect(document.body.style.userSelect).toBe('');
    expect(change).not.toHaveBeenCalled();
  });
  it('keeps restricted widgets fixed and exposes no handles outside Edit mode', () => {
    const locked = { ...fixture('B', 4), metricKey: 'restricted' };
    const view = mount([fixture('A'), locked]);
    expect(screen.queryByRole('button', { name: 'Move B' })).toBeNull();
    fireEvent.pointerDown(
      screen.getByRole('heading', { name: 'A' }).parentElement!,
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
