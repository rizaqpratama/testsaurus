import { BadRequestException } from '@nestjs/common';
import { basename, extname } from 'path';
import type { Request } from 'express';

/** Extensions a user may upload as a test-run artifact. */
export const ALLOWED_ARTIFACT_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.pdf', '.txt', '.json', '.xml', '.csv']);

/** Declared mimetypes accepted alongside the extensions above (both must pass — neither alone is trustworthy). */
export const ALLOWED_ARTIFACT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'application/pdf',
  'text/plain',
  'application/json',
  'text/xml',
  'application/xml',
  'text/csv',
]);

/** Explicitly denied — called out by name in the pentest finding, checked first for a clearer error message. */
export const BLOCKED_ARTIFACT_EXTENSIONS = new Set(['.html', '.htm', '.xhtml', '.shtml', '.svg', '.js', '.mjs', '.cjs']);

/** extension -> canonical, safe Content-Type used when *serving* files back (never trust the stored mimetype). */
export const EXTENSION_CONTENT_TYPE_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
};

/** Throws BadRequestException unless the file's extension and mimetype are both on the allowlist. */
export function assertArtifactFileAllowed(originalName: string, mimetype: string | undefined): void {
  const ext = extname(originalName ?? '').toLowerCase();
  const declaredMime = (mimetype ?? '').split(';')[0].trim().toLowerCase();

  if (BLOCKED_ARTIFACT_EXTENSIONS.has(ext)) {
    throw new BadRequestException(
      `Artifacts of type "${ext}" are not allowed. HTML, SVG and JS files can execute in a browser and are blocked for security reasons.`,
    );
  }
  if (!ALLOWED_ARTIFACT_EXTENSIONS.has(ext)) {
    throw new BadRequestException(
      `Unsupported artifact file type "${ext || '(none)'}". Allowed types: ${[...ALLOWED_ARTIFACT_EXTENSIONS].join(', ')}.`,
    );
  }
  if (!ALLOWED_ARTIFACT_MIME_TYPES.has(declaredMime)) {
    throw new BadRequestException(`Unsupported artifact content type "${mimetype}" for file "${originalName}".`);
  }
}

/** Multer fileFilter — first line of defense, wired into FileInterceptor. */
export function artifactFileFilter(
  _req: Request,
  file: Express.Multer.File,
  callback: (error: Error | null, acceptFile: boolean) => void,
): void {
  try {
    assertArtifactFileAllowed(file.originalname, file.mimetype);
    callback(null, true);
  } catch (err) {
    callback(err as Error, false);
  }
}

/** Serve-time Content-Type resolution — keyed off the object key's extension, never the stored mimetype. */
export function resolveSafeContentType(objectKey: string): string {
  const ext = extname(objectKey).toLowerCase();
  return EXTENSION_CONTENT_TYPE_MAP[ext] ?? 'application/octet-stream';
}

/** Whether the object key's extension is safe to render inline (images, pdf, text, json, xml). */
export function isInlineSafeExtension(objectKey: string): boolean {
  const ext = extname(objectKey).toLowerCase();
  return ext in EXTENSION_CONTENT_TYPE_MAP;
}

/** Filename to send in Content-Disposition — the server-generated object key, not the attacker-influenced original name. */
export function safeDownloadFilename(objectKey: string): string {
  return basename(objectKey);
}
