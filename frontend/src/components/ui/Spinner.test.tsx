import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import Spinner from './Spinner';

describe('Spinner', () => {
  it('renders an SVG element', () => {
    const { container } = render(<Spinner />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.tagName.toLowerCase()).toBe('svg');
  });

  it('has animate-spin class', () => {
    const { container } = render(<Spinner />);
    const svg = container.querySelector('svg');
    expect(svg?.classList.contains('animate-spin')).toBe(true);
  });

  it('has default dimensions', () => {
    const { container } = render(<Spinner />);
    const svg = container.querySelector('svg');
    expect(svg?.classList.contains('h-5')).toBe(true);
    expect(svg?.classList.contains('w-5')).toBe(true);
  });

  it('applies custom className', () => {
    const { container } = render(<Spinner className="custom-class text-blue-500" />);
    const svg = container.querySelector('svg');
    expect(svg?.classList.contains('custom-class')).toBe(true);
    expect(svg?.classList.contains('text-blue-500')).toBe(true);
  });

  it('renders with circle element', () => {
    const { container } = render(<Spinner />);
    const circle = container.querySelector('circle');
    expect(circle).toBeTruthy();
    expect(circle?.classList.contains('opacity-25')).toBe(true);
  });

  it('renders with path element', () => {
    const { container } = render(<Spinner />);
    const path = container.querySelector('path');
    expect(path).toBeTruthy();
    expect(path?.classList.contains('opacity-75')).toBe(true);
  });

  it('has correct viewBox', () => {
    const { container } = render(<Spinner />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
  });
});
