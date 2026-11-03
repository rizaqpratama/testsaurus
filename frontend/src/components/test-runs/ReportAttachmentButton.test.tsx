import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ReportAttachments } from './ReportAttachmentButton';

const image = { id: 'image-1', name: 'bdd-step-screenshot/01-Open_page', mediaType: 'image/png', size: 2048, previewable: true };
const log = { id: 'log-1', name: 'Request', mediaType: 'text/plain', size: 20, previewable: true };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('report attachment previews', () => {
  it('shows thumbnails, navigates images, and closes with Escape', async () => {
    render(<ReportAttachments attachments={[image, { ...image, id: 'image-2', name: 'Second screenshot' }]} projectId={9} runId={178} />);
    const trigger = screen.getByRole('button', { name: `Preview ${image.name}` });
    trigger.focus();
    fireEvent.click(trigger);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next screenshot' }));
    expect(screen.getByRole('heading', { name: 'Second screenshot' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Download' }).getAttribute('href')).toContain('/image-2');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByRole('button', { name: 'Fit to view' })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape', code: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('previews text on click and closes with Escape', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, text: async () => 'POST /cases' });
    vi.stubGlobal('fetch', fetch);
    render(<ReportAttachments attachments={[log]} projectId={9} runId={178} />);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Request/ }));
    expect(await screen.findByText('POST /cases')).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape', code: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('retries failed text previews and keeps unsupported files downloadable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, text: async () => 'Recovered log' }));
    render(<ReportAttachments attachments={[log, { ...log, id: 'zip', name: 'Archive', mediaType: 'application/zip', previewable: false }]} projectId={9} runId={178} />);
    expect(screen.getByRole('link', { name: /Archive/ }).getAttribute('href')).toBe('/api/report-attachments/9/178/zip');
    fireEvent.click(screen.getByRole('button', { name: /Request/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Recovered log')).toBeTruthy();
  });
});
