import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TestRunMeasurement from './TestRunMeasurement';

const { get, update, permission } = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), permission: { write: true } }));
vi.mock('@/lib/api/projects', () => ({ projectsApi: { getAutomationReportingRuns: get, updateAutomationReportingRuns: update } }));
vi.mock('@/lib/useProjectScope', () => ({ useHasScope: () => permission.write }));
afterEach(cleanup);
beforeEach(() => { vi.resetAllMocks(); permission.write = true; get.mockResolvedValue({ data: [{ id: 12 }] }); });

describe('run measurement', () => {
  it('keeps the explanation in a tooltip available on hover and keyboard focus', async () => {
    render(<TestRunMeasurement projectId={7} runId={12} />);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Is measured' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText('Is measured').className).toContain('text-xs');
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    const trigger = screen.getByLabelText('Measurement information');
    fireEvent.pointerMove(trigger, { pointerType: 'mouse' });
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toBe('Include this automated run in project measurement across all builds. Test Runs Measurement.');
    const link = tooltip.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/projects/7/settings/automation-reporting');
    fireEvent.blur(trigger, { relatedTarget: link });
    fireEvent.focus(link);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    fireEvent.focus(trigger);
    expect((await screen.findByRole('tooltip')).textContent).toContain('Test Runs Measurement.');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });

  it('loads persisted membership, removes only this run, and reloads the saved state', async () => {
    const view = render(<TestRunMeasurement projectId={7} runId={12} />);
    const star = screen.getByRole('button', { name: 'Is measured' }) as HTMLButtonElement;
    expect(star.disabled).toBe(true);
    await waitFor(() => expect((star.getAttribute('aria-pressed') === 'true')).toBe(true));
    update.mockResolvedValue({ data: [{ id: 25 }] });
    fireEvent.click(star);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await screen.findByText('Saved. Dashboard refresh pending.');
    expect(update).toHaveBeenCalledWith(7, [], [12]);
    expect((star.getAttribute('aria-pressed') === 'true')).toBe(false);
    expect(screen.getByText(/daily at 00:10 UTC/).className).toBe('sr-only');
    view.unmount();
    get.mockResolvedValue({ data: [{ id: 25 }] });
    render(<TestRunMeasurement projectId={7} runId={12} />);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Is measured' }) as HTMLButtonElement).disabled).toBe(false));
    expect((screen.getByRole('button', { name: 'Is measured' }).getAttribute('aria-pressed') === 'true')).toBe(false);
  });

  it('adds only this run and prevents duplicate saves while the request is pending', async () => {
    get.mockResolvedValue({ data: [{ id: 25 }] });
    let resolve!: (value: unknown) => void;
    update.mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(<TestRunMeasurement projectId={7} runId={12} />);
    const star = screen.getByRole('button', { name: 'Is measured' }) as HTMLButtonElement;
    await waitFor(() => expect(star.disabled).toBe(false));
    fireEvent.click(star);
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(star);
    fireEvent.click(star);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    expect(screen.getByTestId('confirm-dialog-confirm').textContent).toContain('Saving...');
    fireEvent.click(star);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(7, [12], []);
    expect(star.disabled).toBe(true);
    resolve({ data: [{ id: 12 }, { id: 25 }] });
    await waitFor(() => expect((star.getAttribute('aria-pressed') === 'true')).toBe(true));
  });

  it('shows membership to readers without offering an edit', async () => {
    permission.write = false;
    render(<TestRunMeasurement projectId={7} runId={12} />);
    const star = screen.getByRole('button', { name: 'Is measured' }) as HTMLButtonElement;
    await waitFor(() => expect((star.getAttribute('aria-pressed') === 'true')).toBe(true));
    expect(star.disabled).toBe(true);
    expect(update).not.toHaveBeenCalled();
  });

  it('retains the saved state and reports a failed save', async () => {
    update.mockRejectedValue(new Error('At most 50 test runs can be measured'));
    get.mockResolvedValue({ data: [] });
    render(<TestRunMeasurement projectId={7} runId={12} />);
    const star = screen.getByRole('button', { name: 'Is measured' }) as HTMLButtonElement;
    await waitFor(() => expect(star.disabled).toBe(false));
    fireEvent.click(star);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    expect((await screen.findByRole('alert')).textContent).toContain('At most 50');
    expect((star.getAttribute('aria-pressed') === 'true')).toBe(false);
    expect(star.disabled).toBe(false);
  });

  it('keeps editing disabled on load failure and supports retry', async () => {
    get.mockRejectedValueOnce(new Error('offline'));
    render(<TestRunMeasurement projectId={7} runId={12} />);
    await screen.findByRole('alert');
    expect((screen.getByRole('button', { name: 'Is measured' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Is measured' }).getAttribute('aria-pressed') === 'true')).toBe(true));
  });
});
