import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './Dialog';

describe('Dialog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps Radix title id so DialogContent does not warn', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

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
    expect(title.id).toBeTruthy();
    expect(screen.getByRole('dialog').getAttribute('aria-labelledby')).toBe(title.id);

    await waitFor(() => {
      expect(error.mock.calls.flat().join('\n')).not.toContain('DialogContent requires a DialogTitle');
    });
  });
});
