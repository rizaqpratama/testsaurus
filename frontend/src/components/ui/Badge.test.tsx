import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Badge, { Badge as NamedBadge, badgeVariants } from './Badge';

describe('Badge', () => {
  it('renders with default variant', () => {
    render(<NamedBadge>Default</NamedBadge>);
    const badge = screen.getByText('Default');
    expect(badge).toBeTruthy();
    expect(badge.getAttribute('data-variant')).toBe('default');
    expect(badge.getAttribute('data-slot')).toBe('badge');
  });

  it('renders with secondary variant', () => {
    render(<NamedBadge variant="secondary">Secondary</NamedBadge>);
    expect(screen.getByText('Secondary').getAttribute('data-variant')).toBe('secondary');
  });

  it('renders with destructive variant', () => {
    render(<NamedBadge variant="destructive">Destructive</NamedBadge>);
    expect(screen.getByText('Destructive').getAttribute('data-variant')).toBe('destructive');
  });

  it('renders with outline variant', () => {
    render(<NamedBadge variant="outline">Outline</NamedBadge>);
    expect(screen.getByText('Outline').getAttribute('data-variant')).toBe('outline');
  });

  it('renders with ghost variant', () => {
    render(<NamedBadge variant="ghost">Ghost</NamedBadge>);
    expect(screen.getByText('Ghost').getAttribute('data-variant')).toBe('ghost');
  });

  it('renders with link variant', () => {
    render(<NamedBadge variant="link">Link</NamedBadge>);
    expect(screen.getByText('Link').getAttribute('data-variant')).toBe('link');
  });

  it('applies custom className', () => {
    render(<NamedBadge className="custom-class">Custom</NamedBadge>);
    expect(screen.getByText('Custom').classList.contains('custom-class')).toBe(true);
  });

  it('renders as child component when asChild is true', () => {
    render(
      <NamedBadge asChild>
        <a href="/test">Link Badge</a>
      </NamedBadge>
    );
    const link = screen.getByRole('link', { name: 'Link Badge' });
    expect(link).toBeTruthy();
    expect(link.getAttribute('data-slot')).toBe('badge');
  });

  it('spreads additional props', () => {
    render(<NamedBadge data-testid="custom-badge" aria-label="Test badge">Props</NamedBadge>);
    expect(screen.getByTestId('custom-badge')).toBeTruthy();
    expect(screen.getByLabelText('Test badge')).toBeTruthy();
  });
});

describe('ColorBadge', () => {
  it('renders with custom color', () => {
    render(<Badge label="Colored" color="#ff0000" />);
    const badge = screen.getByText('Colored');
    expect(badge).toBeTruthy();
    const style = badge.getAttribute('style') || '';
    expect(style).toContain('background-color');
    expect(style).toContain('#ff0000');
  });

  it('renders without color using default Badge', () => {
    render(<Badge label="No Color" />);
    expect(screen.getByText('No Color').getAttribute('data-slot')).toBe('badge');
  });

  it('applies custom className', () => {
    render(<Badge label="Styled" color="#00ff00" className="extra-class" />);
    expect(screen.getByText('Styled').classList.contains('extra-class')).toBe(true);
  });
});

describe('badgeVariants', () => {
  it('exports cva variants', () => {
    expect(badgeVariants).toBeDefined();
    expect(badgeVariants({ variant: 'default' })).toContain('bg-[var(--surface-400)]');
  });
});
