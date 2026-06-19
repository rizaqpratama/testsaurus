import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Input, { Input as NamedInput } from './Input';

describe('Input', () => {
  it('renders an input element', () => {
    const { container } = render(<NamedInput />);
    const input = container.querySelector('input');
    expect(input).toBeTruthy();
    expect(input?.getAttribute('data-slot')).toBe('input');
  });

  it('renders with type attribute', () => {
    const { container } = render(<NamedInput type="email" />);
    const input = container.querySelector('input');
    expect(input?.getAttribute('type')).toBe('email');
  });

  it('renders with placeholder', () => {
    const { container } = render(<NamedInput placeholder="Enter text" />);
    const input = container.querySelector('input');
    expect(input?.getAttribute('placeholder')).toBe('Enter text');
  });

  it('handles change events', () => {
    const handleChange = vi.fn();
    const { container } = render(<NamedInput onChange={handleChange} />);
    const input = container.querySelector('input');
    fireEvent.change(input!, { target: { value: 'new value' } });
    expect(handleChange).toHaveBeenCalledTimes(1);
  });

  it('renders as disabled', () => {
    const { container } = render(<NamedInput disabled />);
    const input = container.querySelector('input');
    expect(input?.hasAttribute('disabled')).toBe(true);
  });

  it('applies custom className', () => {
    const { container } = render(<NamedInput className="custom-class" />);
    const input = container.querySelector('input');
    expect(input?.classList.contains('custom-class')).toBe(true);
  });

  it('spreads additional props', () => {
    const { container } = render(<NamedInput data-testid="custom-input" />);
    const input = container.querySelector('input');
    expect(input?.getAttribute('data-testid')).toBe('custom-input');
  });
});

describe('InputField', () => {
  it('renders with label', () => {
    render(<Input label="Email" />);
    expect(screen.getAllByText('Email')[0]).toBeTruthy();
  });

  it('renders error message', () => {
    render(<Input error="Invalid email" />);
    expect(screen.getAllByText('Invalid email')[0]).toBeTruthy();
  });

  it('applies error styling when error is present', () => {
    const { container } = render(<Input error="Error" />);
    const input = container.querySelector('input');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
  });

  it('does not apply error styling when no error', () => {
    const { container } = render(<Input />);
    const input = container.querySelector('input');
    expect(input?.getAttribute('aria-invalid')).toBe('false');
  });

  it('renders with placeholder', () => {
    const { container } = render(<Input placeholder="Enter name" label="Name" />);
    const input = container.querySelector('input');
    expect(input?.getAttribute('placeholder')).toBe('Enter name');
  });

  it('handles change events', () => {
    const handleChange = vi.fn();
    const { container } = render(<Input onChange={handleChange} label="Name" />);
    const input = container.querySelector('input');
    fireEvent.change(input!, { target: { value: 'John' } });
    expect(handleChange).toHaveBeenCalledTimes(1);
  });
});
