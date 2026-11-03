'use client';

import { useState } from 'react';
import Image from 'next/image';
import { FileText, Download, ImageIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import type { TestRunReportAttachmentRef } from '@testsaurus/shared';
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';

const TEXT_MIME_TYPES = new Set(['text/plain', 'text/csv', 'application/json', 'text/xml', 'application/xml']);
const isImage = (a: TestRunReportAttachmentRef) => a.previewable && a.mediaType.startsWith('image/');

export function reportAttachmentPath(projectId: number, runId: number, attachmentId: string, inline: boolean): string {
  return `/api/report-attachments/${projectId}/${runId}/${attachmentId}${inline ? '?inline=1' : ''}`;
}

function sizeLabel(size: number | null): string | null {
  if (size == null) return null;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function ReportAttachments({ attachments, projectId, runId }: {
  attachments: TestRunReportAttachmentRef[]; projectId: number; runId: number;
}) {
  const images = attachments.filter(isImage);
  const files = attachments.filter((a) => !isImage(a));
  return <div className="flex min-w-0 flex-col gap-3">
    {files.length > 0 && <ul className="flex min-w-0 flex-col gap-1">{files.map((a) =>
      <li key={a.id}><ReportAttachmentButton attachment={a} projectId={projectId} runId={runId} /></li>,
    )}</ul>}
    {images.length > 0 && <div>
      <p className="mb-2 text-xs text-[var(--muted-foreground)]">Screenshots · {images.length}</p>
      <ul className="grid grid-cols-2 gap-2">{images.map((a) =>
        <li key={a.id} className="min-w-0"><ReportAttachmentButton attachment={a} images={images} projectId={projectId} runId={runId} /></li>,
      )}</ul>
    </div>}
  </div>;
}

export function ReportAttachmentButton({ attachment, projectId, runId, images = [attachment] }: {
  attachment: TestRunReportAttachmentRef; projectId: number; runId: number; images?: TestRunReportAttachmentRef[];
}) {
  const image = isImage(attachment);
  const text = attachment.previewable && (TEXT_MIME_TYPES.has(attachment.mediaType) || attachment.mediaType.startsWith('text/'));
  const [selected, setSelected] = useState(attachment);
  const [zoom, setZoom] = useState(false);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const [textError, setTextError] = useState(false);
  const path = (a: TestRunReportAttachmentRef, inline: boolean) => reportAttachmentPath(projectId, runId, a.id, inline);
  const index = images.findIndex((a) => a.id === selected.id);
  const size = sizeLabel(attachment.size);

  const loadText = async () => {
    if (textContent !== null || textLoading) return;
    setTextLoading(true);
    setTextError(false);
    try {
      const res = await fetch(path(attachment, true));
      if (!res.ok) throw new Error('Attachment request failed');
      setTextContent(await res.text());
    } catch { setTextError(true); }
    finally { setTextLoading(false); }
  };

  const label = <><FileText aria-hidden="true" className="size-4 shrink-0 text-[var(--muted-foreground)]" /><span className="min-w-0 flex-1 truncate" title={attachment.name}>{attachment.name}</span>{size && <span className="shrink-0 text-xs text-[var(--muted-foreground)]">{size}</span>}</>;
  const rowClass = 'flex w-full min-w-0 items-center gap-2 rounded-[var(--rounded-sm)] px-2 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--surface-100)] focus-visible:outline focus-visible:outline-[var(--accent)]';
  if (!image && !text) return <a href={path(attachment, false)} className={rowClass}>{label}<Download aria-hidden="true" className="size-3 shrink-0" /></a>;

  return <Dialog onOpenChange={(open) => {
    if (open) { setSelected(attachment); setZoom(false); if (text) void loadText(); }
  }}>
    <DialogTrigger asChild>
      {image ? <button type="button" aria-label={`Preview ${attachment.name}`} title={attachment.name} className="w-full overflow-hidden rounded-[var(--rounded-md)] border border-[var(--hairline)] text-left hover:border-[var(--accent)] focus-visible:outline focus-visible:outline-[var(--accent)]">
        <span className="relative flex aspect-video items-center justify-center bg-[var(--surface-100)]">
          {failedImage === attachment.id ? <ImageIcon aria-hidden="true" className="size-6 text-[var(--muted-foreground)]" /> : <Image unoptimized fill sizes="240px" src={path(attachment, true)} alt="" className="object-contain" onError={() => setFailedImage(attachment.id)} />}
        </span>
        <span className="flex flex-col gap-1 p-2"><span className="truncate text-xs text-[var(--ink)]">{attachment.name.replace(/^bdd-step-screenshot\//, '').replace(/_/g, ' ')}</span><span className="text-xs text-[var(--muted-foreground)]">Image{size ? ` · ${size}` : ''}</span></span>
      </button> : <button type="button" aria-label={attachment.name} className={rowClass}>{label}</button>}
    </DialogTrigger>
    <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-6xl">
      <DialogHeader className="min-w-0 pr-8">
        <DialogTitle className="break-all leading-normal">{selected.name}</DialogTitle>
        <DialogDescription>{selected.mediaType}{sizeLabel(selected.size) ? ` · ${sizeLabel(selected.size)}` : ''} · Press Esc to close</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-2">
        {image && <>
          <Button variant="outline" size="sm" onClick={() => setZoom(!zoom)}>{zoom ? 'Fit to view' : 'Zoom in'}</Button>
          {images.length > 1 && <>
            <Button variant="outline" size="icon-sm" aria-label="Previous screenshot" disabled={index <= 0} onClick={() => { setSelected(images[index - 1]); setZoom(false); }}><ChevronLeft /></Button>
            <span className="text-xs text-[var(--muted-foreground)]">{index + 1} / {images.length}</span>
            <Button variant="outline" size="icon-sm" aria-label="Next screenshot" disabled={index >= images.length - 1} onClick={() => { setSelected(images[index + 1]); setZoom(false); }}><ChevronRight /></Button>
          </>}
        </>}
        <a href={path(selected, false)} className="ml-auto flex items-center gap-1 text-sm text-[var(--accent)] hover:underline"><Download className="size-4" />Download</a>
      </div>
      <div className="min-h-0 overflow-auto rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-100)] p-3">
        {image ? failedImage === selected.id ? <p role="alert" className="text-sm text-[var(--destructive)]">Unable to load image. You can download the attachment.</p> : <div className="relative" style={{ width: zoom ? '200%' : '100%', height: zoom ? '120vh' : '60vh' }}><Image key={selected.id} unoptimized fill sizes="90vw" src={path(selected, true)} alt={selected.name} className="object-contain" onError={() => setFailedImage(selected.id)} /></div>
          : textLoading ? <p role="status">Loading...</p> : textError ? <div role="alert" className="flex items-center gap-2 text-[var(--destructive)]">Failed to load file content.<Button variant="outline" size="sm" onClick={() => void loadText()}>Retry</Button></div> : <pre className="whitespace-pre-wrap break-words font-mono text-xs text-[var(--ink)]">{textContent}</pre>}
      </div>
    </DialogContent>
  </Dialog>;
}
