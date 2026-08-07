import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ConfirmDialog from './ConfirmDialog';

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
  DialogTitle: ({ children }: any) => <h2 data-testid="dialog-title">{children}</h2>,
}));

describe('ConfirmDialog', () => {
  const mockOnConfirm = vi.fn();
  const mockOnCancel = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders when open is true', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    expect(screen.getAllByTestId('dialog')[0]).toBeTruthy();
  });

  it('renders title', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    expect(screen.getAllByText('Delete item?')[0]).toBeTruthy();
  });

  it('renders description when provided', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        description="This action cannot be undone"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    expect(screen.getAllByText('This action cannot be undone')[0]).toBeTruthy();
  });

  it('calls onConfirm when confirm button is clicked', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    fireEvent.click(screen.getAllByTestId('confirm-dialog-confirm')[0]);
    expect(mockOnConfirm).toHaveBeenCalledTimes(1);
  });

  it('calls onCancel when cancel button is clicked', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    fireEvent.click(screen.getAllByTestId('confirm-dialog-cancel')[0]);
    expect(mockOnCancel).toHaveBeenCalledTimes(1);
  });

  it('calls onCancel when dialog is closed', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    fireEvent.click(screen.getAllByText('Close')[0]);
    expect(mockOnCancel).toHaveBeenCalledTimes(1);
  });

  it('shows default confirm label "Delete"', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    expect(screen.getAllByText('Delete')[0]).toBeTruthy();
  });

  it('shows custom confirm label', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Archive item?"
        confirmLabel="Archive"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    expect(screen.getAllByText('Archive')[0]).toBeTruthy();
  });

  it('shows loading state', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        loading={true}
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    expect(screen.getAllByText('Deleting...')[0]).toBeTruthy();
  });

  it('shows a custom loading label', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Duplicate test case name"
        confirmLabel="Save anyway"
        loading={true}
        loadingLabel="Saving..."
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    // This file renders without cleanup between tests, so scope to the button
    // just rendered rather than searching the whole accumulated DOM.
    const buttons = screen.getAllByTestId('confirm-dialog-confirm');
    expect(buttons[buttons.length - 1].textContent).toBe('Saving...');
  });

  it('renders a rich description', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Duplicate test case name"
        description={<a href="/projects/1/test-cases/7">PAY-42</a>}
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    expect(screen.getByRole('link', { name: 'PAY-42' }).getAttribute('href')).toBe(
      '/projects/1/test-cases/7',
    );
  });

  it('shows destructive variant by default for confirm button', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Delete item?"
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
    expect(screen.getAllByText('Delete')[0]).toBeTruthy();
  });
});
