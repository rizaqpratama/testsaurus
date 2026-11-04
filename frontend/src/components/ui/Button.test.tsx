import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import Button, { Button as NamedButton, buttonVariants } from './Button';

describe('Button', () => {
  it('renders as a button element', () => {
    render(<NamedButton>Click me</NamedButton>);
    const button = screen.getByRole('button', { name: 'Click me' });
    expect(button).toBeTruthy();
    expect(button.getAttribute('data-slot')).toBe('button');
  });

  it('renders with default variant and size', () => {
    render(<NamedButton>Default</NamedButton>);
    const button = screen.getByRole('button', { name: 'Default' });
    expect(button.getAttribute('data-variant')).toBe('default');
    expect(button.getAttribute('data-size')).toBe('default');
  });

  it('renders with cta variant', () => {
    render(<NamedButton variant="cta">CTA</NamedButton>);
    expect(screen.getByRole('button', { name: 'CTA' }).getAttribute('data-variant')).toBe('cta');
  });

  it('renders with outline variant', () => {
    render(<NamedButton variant="outline">Outline</NamedButton>);
    expect(screen.getByRole('button', { name: 'Outline' }).getAttribute('data-variant')).toBe('outline');
  });

  it('renders with secondary variant', () => {
    render(<NamedButton variant="secondary">Secondary</NamedButton>);
    expect(screen.getByRole('button', { name: 'Secondary' }).getAttribute('data-variant')).toBe('secondary');
  });

  it('renders with subtle variant', () => {
    render(<NamedButton variant="subtle">Subtle</NamedButton>);
    expect(screen.getByRole('button', { name: 'Subtle' }).getAttribute('data-variant')).toBe('subtle');
  });

  it('renders with ghost variant', () => {
    render(<NamedButton variant="ghost">Ghost</NamedButton>);
    expect(screen.getByRole('button', { name: 'Ghost' }).getAttribute('data-variant')).toBe('ghost');
  });

  it('renders with destructive variant', () => {
    render(<NamedButton variant="destructive">Destructive</NamedButton>);
    expect(screen.getByRole('button', { name: 'Destructive' }).getAttribute('data-variant')).toBe('destructive');
  });

  it('renders with link variant', () => {
    render(<NamedButton variant="link">Link</NamedButton>);
    expect(screen.getByRole('button', { name: 'Link' }).getAttribute('data-variant')).toBe('link');
  });

  it('offers theme-aware neutral links without changing accent links', () => {
    render(<NamedButton variant="link-neutral">Neutral link</NamedButton>);
    const button = screen.getByRole('button', { name: 'Neutral link' });
    expect(button.className).toContain('text-[var(--foreground)]');
    expect(button.className).toContain('hover:underline');
    expect(button.className).not.toContain('text-[var(--accent)]');
    expect(buttonVariants({ variant: 'link' })).toContain('text-[var(--accent)]');
  });

  it('renders with xs size', () => {
    render(<NamedButton size="xs">XS</NamedButton>);
    expect(screen.getByRole('button', { name: 'XS' }).getAttribute('data-size')).toBe('xs');
  });

  it('renders with sm size', () => {
    render(<NamedButton size="sm">SM</NamedButton>);
    expect(screen.getByRole('button', { name: 'SM' }).getAttribute('data-size')).toBe('sm');
  });

  it('renders with lg size', () => {
    render(<NamedButton size="lg">LG</NamedButton>);
    expect(screen.getByRole('button', { name: 'LG' }).getAttribute('data-size')).toBe('lg');
  });

  it('renders with icon size', () => {
    render(<NamedButton size="icon" aria-label="Icon button">Icon</NamedButton>);
    expect(screen.getByRole('button', { name: 'Icon button' }).getAttribute('data-size')).toBe('icon');
  });

  it('applies custom className', () => {
    render(<NamedButton className="custom-class">Custom</NamedButton>);
    expect(screen.getByRole('button', { name: 'Custom' }).classList.contains('custom-class')).toBe(true);
  });

  it('renders as child component when asChild is true', () => {
    render(
      <NamedButton asChild>
        <a href="/test">Link Button</a>
      </NamedButton>
    );
    const link = screen.getByRole('link', { name: 'Link Button' });
    expect(link).toBeTruthy();
    expect(link.getAttribute('data-slot')).toBe('button');
  });

  it('handles click events', () => {
    const handleClick = vi.fn();
    render(<NamedButton onClick={handleClick}>Click</NamedButton>);
    screen.getByRole('button', { name: 'Click' }).click();
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('is disabled when disabled prop is true', () => {
    render(<NamedButton disabled>Disabled</NamedButton>);
    expect(screen.getByRole('button', { name: 'Disabled' }).hasAttribute('disabled')).toBe(true);
  });

  it('spreads additional props', () => {
    render(<NamedButton data-testid="custom-button" type="submit">Props</NamedButton>);
    expect(screen.getByTestId('custom-button')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Props' })[0].getAttribute('type')).toBe('submit');
  });
});

describe('buttonVariants', () => {
  it('exports cva variants', () => {
    expect(buttonVariants).toBeDefined();
    expect(buttonVariants({ variant: 'cta' })).toContain('bg-[var(--primary)]');
  });
});
