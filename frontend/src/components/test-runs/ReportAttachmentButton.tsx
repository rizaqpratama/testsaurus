'use client';

import { useState } from 'react';
import type { TestRunReportAttachmentRef } from '@testsaurus/shared';

const TEXT_MIME_TYPES = new Set(['text/plain', 'text/csv', 'application/json', 'text/xml', 'application/xml']);

export function reportAttachmentPath(projectId: number, runId: number, attachmentId: string, inline: boolean): string {
  return `/api/report-attachments/${projectId}/${runId}/${attachmentId}${inline ? '?inline=1' : ''}`;
}

function sizeLabel(size: number | null): string | null {
  if (size == null) return null;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

/** In-page image lightbox and text viewer, same interaction as result artifacts. */
export function ReportAttachmentButton({
  attachment,
  projectId,
  runId,
}: {
  attachment: TestRunReportAttachmentRef;
  projectId: number;
  runId: number;
}) {
  const inlineUrl = reportAttachmentPath(projectId, runId, attachment.id, true);
  const downloadUrl = reportAttachmentPath(projectId, runId, attachment.id, false);
  const isImage = attachment.previewable && attachment.mediaType.startsWith('image/');
  const isText = attachment.previewable && (TEXT_MIME_TYPES.has(attachment.mediaType) || attachment.mediaType.startsWith('text/'));
  const [lightbox, setLightbox] = useState(false);
  const [textViewer, setTextViewer] = useState(false);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const size = sizeLabel(attachment.size);

  const openTextViewer = async () => {
    setTextViewer(true);
    if (textContent !== null) return;
    setTextLoading(true);
    try {
      const res = await fetch(inlineUrl);
      setTextContent(res.ok ? await res.text() : 'Failed to load file content.');
    } catch {
      setTextContent('Failed to load file content.');
    } finally {
      setTextLoading(false);
    }
  };

  return (
    <>
      <span className="inline-flex items-center gap-2">
        {isImage ? (
          <button type="button" onClick={() => setLightbox(true)} className="text-left text-[var(--accent)] underline-offset-2 hover:underline">
            {attachment.name}
          </button>
        ) : isText ? (
          <button type="button" onClick={() => void openTextViewer()} className="text-left text-[var(--accent)] underline-offset-2 hover:underline">
            {attachment.name}
          </button>
        ) : (
          <a href={downloadUrl} className="text-[var(--accent)] underline-offset-2 hover:underline">
            {attachment.name}
          </a>
        )}
        {size && <span className="text-xs text-[var(--muted-foreground)]">{size}</span>}
      </span>

      {lightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setLightbox(false)}>
          <img
            src={inlineUrl}
            alt={attachment.name}
            className="max-h-full max-w-full rounded object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
          <button type="button" onClick={() => setLightbox(false)} className="absolute top-4 right-4 text-white/80 hover:text-white" aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}

      {textViewer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setTextViewer(false)}>
          <div
            className="relative flex max-h-[85vh] w-full max-w-4xl flex-col rounded-[var(--rounded-lg)] bg-[var(--surface-100)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--hairline)] px-4 py-3">
              <span className="truncate text-sm font-medium text-[var(--ink)]">{attachment.name}</span>
              <div className="ml-3 flex shrink-0 items-center gap-2">
                <a href={downloadUrl} className="text-xs text-[var(--accent)] hover:underline">Download</a>
                <button type="button" onClick={() => setTextViewer(false)} className="text-[var(--muted-foreground)] hover:text-[var(--ink)]" aria-label="Close">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {textLoading ? (
                <p className="text-sm text-[var(--muted-foreground)]">Loading...</p>
              ) : (
                <pre className="whitespace-pre-wrap break-words font-mono text-xs text-[var(--ink)]">{textContent}</pre>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
