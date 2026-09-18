import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './Dialog';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Dialog', () => {
  it('associates DialogContent with its title without Radix accessibility warnings', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit next execution</DialogTitle>
            <DialogDescription>Visible title for the dialog.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );

    const title = await screen.findByText('Edit next execution');
    const dialog = screen.getByRole('dialog');

    expect(title.id).not.toBe('');
    expect(dialog.getAttribute('aria-labelledby')).toBe(title.id);

    await waitFor(() => {
      expect(consoleError.mock.calls.flat().join('\n')).not.toContain(
        'DialogContent requires a `DialogTitle`',
      );
    });
  });
});
