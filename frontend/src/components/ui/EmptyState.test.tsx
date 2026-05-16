import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import EmptyState from './EmptyState';

describe('EmptyState', () => {
  it('renders title', () => {
    render(<EmptyState title="No items found" />);
    expect(screen.getAllByText('No items found')[0]).toBeTruthy();
  });

  it('renders description when provided', () => {
    render(<EmptyState title="No items" description="Try adjusting your search" />);
    expect(screen.getAllByText('Try adjusting your search')[0]).toBeTruthy();
  });

  it('renders action when provided', () => {
    render(
      <EmptyState
        title="No items"
        action={<button>Create Item</button>}
      />
    );
    expect(screen.getAllByRole('button', { name: 'Create Item' })[0]).toBeTruthy();
  });

  it('renders with icon', () => {
    const { container } = render(<EmptyState title="Empty" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
  });

  it('renders with correct container classes', () => {
    const { container } = render(<EmptyState title="Empty" description="Nothing here" />);
    const container_div = container.firstChild;
    expect(container_div).toBeTruthy();
    const className = (container_div as HTMLElement).className;
    expect(className).toContain('flex');
    expect(className).toContain('flex-col');
    expect(className).toContain('items-center');
    expect(className).toContain('justify-center');
    expect(className).toContain('text-center');
  });
});
