import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import {
  IconMaximize,
  IconRestore,
  IconDockRight,
  IconFloat,
  IconThumbUp,
  IconThumbDown,
  IconRegenerate,
} from './icons';

afterEach(cleanup);

describe('AI icons', () => {
  it('renders IconMaximize as an svg', () => {
    render(<IconMaximize />);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('renders IconRestore as an svg', () => {
    render(<IconRestore />);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('renders IconDockRight as an svg', () => {
    render(<IconDockRight />);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('renders IconFloat as an svg', () => {
    render(<IconFloat />);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('renders IconThumbUp filled', () => {
    render(<IconThumbUp filled={true} />);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('renders IconThumbUp unfilled', () => {
    render(<IconThumbUp filled={false} />);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('renders IconThumbDown filled', () => {
    render(<IconThumbDown filled={true} />);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('renders IconThumbDown unfilled', () => {
    render(<IconThumbDown filled={false} />);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('renders IconRegenerate as an svg', () => {
    render(<IconRegenerate />);
    expect(document.querySelector('svg')).toBeTruthy();
  });
});
