import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Modal from './Modal';

// Mock the Dialog component
vi.mock('./Dialog', () => ({
  Dialog: ({ open, onOpenChange, children }: any) => {
    if (!open) return null;
    return (
      <div role="dialog" aria-modal="true" data-testid="dialog">
        <button onClick={() => onOpenChange(false)}>Close</button>
        {children}
      </div>
    );
  },
  DialogContent: ({ children, className }: any) => (
    <div className={className} data-testid="dialog-content">{children}</div>
  ),
  DialogHeader: ({ children }: any) => <div data-testid="dialog-header">{children}</div>,
  DialogTitle: ({ children, id }: any) => <h2 id={id} data-testid="dialog-title">{children}</h2>,
}));

describe('Modal', () => {
  const mockOnClose = vi.fn();

  it('renders when open is true', () => {
    render(
      <Modal open={true} onClose={mockOnClose} title="Test Modal">
        <p>Modal content</p>
      </Modal>
    );
    expect(screen.getAllByTestId('dialog')[0]).toBeTruthy();
  });

  it('renders title', () => {
    render(
      <Modal open={true} onClose={mockOnClose} title="Test Title">
        <p>Content</p>
      </Modal>
    );
    expect(screen.getAllByText('Test Title')[0]).toBeTruthy();
  });

  it('renders children', () => {
    render(
      <Modal open={true} onClose={mockOnClose} title="Test Modal">
        <p>Child content</p>
      </Modal>
    );
    expect(screen.getAllByText('Child content')[0]).toBeTruthy();
  });

  it('calls onClose when dialog is closed', () => {
    render(
      <Modal open={true} onClose={mockOnClose} title="Test Modal">
        <p>Content</p>
      </Modal>
    );
    fireEvent.click(screen.getAllByText('Close')[0]);
    expect(mockOnClose).toHaveBeenCalledTimes(1);
  });

  it('applies overflow styles', () => {
    render(
      <Modal open={true} onClose={mockOnClose} title="Test Modal">
        <p>Content</p>
      </Modal>
    );
    const content = screen.getAllByTestId('dialog-content')[0];
    expect(content.className).toContain('max-h-[90vh]');
    expect(content.className).toContain('overflow-y-auto');
  });
});
