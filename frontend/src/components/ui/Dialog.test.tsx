import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './Dialog';

afterEach(cleanup);

describe('Dialog', () => {
  it('associates DialogContent with its DialogTitle without a Radix accessibility error', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { unmount } = render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Edit next execution</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );

    expect(consoleError).not.toHaveBeenCalledWith(
      expect.stringContaining('DialogContent requires a `DialogTitle`'),
    );
    const dialog = screen.getByRole('dialog');
    const title = screen.getByText('Edit next execution');
    expect(dialog.getAttribute('aria-labelledby')).toBe(title.id);
    expect(title.id).not.toBe('');
    unmount();
    consoleError.mockRestore();
  });
});
