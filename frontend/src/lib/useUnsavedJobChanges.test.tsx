import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowAppNavigation } from './navigation-guard';
import { useUnsavedJobChanges } from './useUnsavedJobChanges';
function Page({ dirty }: { dirty: boolean }) {
  useUnsavedJobChanges(dirty);
  return <a href="/another-page">Leave draft</a>;
}
beforeEach(() => { window.confirm = vi.fn().mockReturnValue(false); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Unsaved job navigation', () => {
  it('protects project and tab navigation initiated programmatically by the app shell', () => {
    render(<Page dirty />);
    expect(allowAppNavigation('/projects/99')).toBe(false);
    expect(allowAppNavigation('/projects/7/test-cases/12')).toBe(false);
    vi.mocked(window.confirm).mockReturnValue(true);
    expect(allowAppNavigation('/projects/99')).toBe(true);
  });

  it('protects refresh and cancelled browser history navigation', () => {
    render(<Page dirty />);
    const restore = vi.spyOn(window.history, 'pushState').mockImplementation(() => {});
    const event = new PopStateEvent('popstate', { state: {} });
    window.dispatchEvent(event);
    expect(window.confirm).toHaveBeenCalledWith('Discard unsaved job settings changes?');
    expect(restore).toHaveBeenCalledWith(window.history.state, '', window.location.href);
    const unload = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
  });

  it('blocks a rejected link navigation and accepts an approved one', () => {
    render(<Page dirty />);
    expect(fireEvent.click(screen.getByRole('link'))).toBe(false);
    vi.mocked(window.confirm).mockReturnValue(true);
    expect(fireEvent.click(screen.getByRole('link'))).toBe(true);
  });

  it('cleans up guards after a successful save clears dirty state', () => {
    const view = render(<Page dirty />);
    view.rerender(<Page dirty={false} />);
    const unload = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(window.confirm).not.toHaveBeenCalled();
  });
});
