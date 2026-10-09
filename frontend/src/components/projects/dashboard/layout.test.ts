import { describe, it, expect } from 'vitest';
import { changeLayout, moveWidget } from './layout';
const widget = (id: string, y: number) =>
  ({
    id,
    layouts: {
      desktop: { x: 0, y, w: 4, h: 2 },
      tablet: { x: 0, y, w: 3, h: 2 },
      mobile: { x: 0, y, w: 1, h: 2 },
    },
  }) as any;
describe('Dashboard layouts', () => {
  it('moves colliding widgets below the edited widget', () => {
    const result = changeLayout(
      [widget('a', 0), widget('b', 2)],
      'a',
      'desktop',
      { h: 4 },
    );
    expect(result[1].layouts.desktop.y).toBe(4);
    expect(result[1].layouts.tablet.y).toBe(2);
  });
  it('bounds touch/keyboard changes and keeps other breakpoints independent', () => {
    const original = [widget('a', 0)];
    const result = changeLayout(original, 'a', 'mobile', {
      w: 12,
      x: 5,
      y: -1,
      h: 30,
    });
    expect(result[0].layouts.mobile).toEqual({ x: 0, y: 0, w: 1, h: 20 });
    expect(result[0].layouts.desktop).toEqual(original[0].layouts.desktop);
    expect(original[0].layouts.mobile.h).toBe(2);
  });
  it('moves a widget without changing metric config or another breakpoint', () => {
    const original = [widget('a', 0), widget('b', 2)];
    const result = moveWidget(original, 'b', 'desktop', -1);
    expect(result[1].layouts.desktop.y).toBe(0);
    expect(result[0].layouts.desktop.y).toBe(2);
    expect(result[1].layouts.mobile.y).toBe(2);
  });
});
