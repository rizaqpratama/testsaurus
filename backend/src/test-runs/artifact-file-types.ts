import { BadRequestException } from '@nestjs/common';
import { extname } from 'path';
import {
  TEST_RUN_ATTACHMENT_EXTENSIONS,
  MAX_TEST_RUN_ATTACHMENT_BYTES,
} from '@testsaurus/shared';

/**
 * Artifact upload/serve policy.
 *
 * Two rules make attachments safe, and they work together:
 *
 *  1. Uploads are restricted to a known extension list (`assertAllowedArtifactUpload`).
 *  2. What we serve is derived from the *stored key's* extension, never from the
 *     MIME type the uploader declared (`resolveServedFile`). A multipart
 *     Content-Type is attacker-controlled, so echoing it back turns any
 *     attachment into whatever content type the attacker wants — an HTML page
 *     served from our own origin, for instance.
 *
 * Rule 2 also covers artifacts we did not accept through the upload endpoint —
 * CI-ingested Allure attachments land in the same bucket and are served by the
 * same route, so an `.html` attachment inside a build's zip downloads instead
 * of executing.
 */

/**
 * Extensions the UI renders inline (thumbnails and the lightbox). Kept
 * deliberately narrow: every entry here is a format browsers treat as an image
 * and refuse to script. `.svg` is NOT an image for this purpose — it is a
 * document that can carry script, and it executes when opened directly.
 */
const INLINE_IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

/**
 * Extensions accepted as attachments but never rendered — reports, logs and
 * trace bundles. These are always handed to the browser as a download.
 */
const DOWNLOAD_ONLY_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.log': 'text/plain',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.zip': 'application/zip',
};

/**
 * Every extension the upload endpoint accepts. The list itself is shared with
 * the frontend; the two maps above assign each entry its serving behaviour, so
 * this assertion fails the build if an extension is added in one place only.
 */
export const ALLOWED_ARTIFACT_EXTENSIONS: readonly string[] = TEST_RUN_ATTACHMENT_EXTENSIONS;

const CLASSIFIED_EXTENSIONS = new Set([
  ...Object.keys(INLINE_IMAGE_TYPES),
  ...Object.keys(DOWNLOAD_ONLY_TYPES),
]);
for (const ext of TEST_RUN_ATTACHMENT_EXTENSIONS) {
  if (!CLASSIFIED_EXTENSIONS.has(ext)) {
    throw new Error(`Artifact extension "${ext}" is allowlisted but has no serving rule`);
  }
}

/** Per-file cap for manually attached artifacts. Multer buffers in memory. */
export const MAX_ARTIFACT_UPLOAD_BYTES = MAX_TEST_RUN_ATTACHMENT_BYTES;

/**
 * Per-file cap for CI result uploads. Higher than an attachment because a QA
 * report bundle for a full suite is legitimately large.
 */
export const MAX_INGEST_UPLOAD_BYTES = 100 * 1024 * 1024;

export type ServedFile = {
  /** Content-Type header to send. Derived from the key, never from the upload. */
  contentType: string;
  /** true when the browser may render it in place; false forces a download. */
  inline: boolean;
};

/**
 * The canonical MIME type for an accepted extension — what we record on the
 * artifact row so the stored value matches what the serve route will send.
 */
export function canonicalArtifactMimeType(filename: string): string | null {
  const ext = extname(filename).toLowerCase();
  return INLINE_IMAGE_TYPES[ext] ?? DOWNLOAD_ONLY_TYPES[ext] ?? null;
}

/**
 * Decide how to serve a stored object. Anything we do not positively recognise
 * — legacy uploads, CI attachments in formats we never allowlisted — falls
 * through to an opaque download, which is the safe default.
 */
export function resolveServedFile(storedKey: string): ServedFile {
  const ext = extname(storedKey).toLowerCase();
  const inlineType = INLINE_IMAGE_TYPES[ext];
  if (inlineType) return { contentType: inlineType, inline: true };
  return { contentType: 'application/octet-stream', inline: false };
}

/**
 * Reject an upload whose extension is not on the list. Runs before anything
 * touches storage.
 */
export function assertAllowedArtifactUpload(file: {
  originalname?: string;
  size?: number;
}): void {
  const name = file?.originalname ?? '';
  const ext = extname(name).toLowerCase();

  if (!ext) {
    throw new BadRequestException(
      `Attachment "${name}" has no file extension. Allowed types: ${ALLOWED_ARTIFACT_EXTENSIONS.join(', ')}`,
    );
  }
  if (!canonicalArtifactMimeType(name)) {
    throw new BadRequestException(
      `File type "${ext}" is not allowed for test run attachments. Allowed types: ${ALLOWED_ARTIFACT_EXTENSIONS.join(', ')}`,
    );
  }
  if (typeof file.size === 'number' && file.size > MAX_ARTIFACT_UPLOAD_BYTES) {
    throw new BadRequestException(
      `Attachment exceeds the ${Math.floor(MAX_ARTIFACT_UPLOAD_BYTES / 1024 / 1024)}MB limit`,
    );
  }
}

/**
 * Build a Content-Disposition header. The filename reaches us from the
 * uploader, so it is stripped of anything that could break out of the header
 * (CR/LF, quotes, backslashes) or of the directory (path separators), then sent
 * twice: a conservative ASCII form plus an RFC 5987 form for everyone else.
 */
export function contentDispositionHeader(inline: boolean, filename: string): string {
  const disposition = inline ? 'inline' : 'attachment';
  const base = (filename || 'download').split(/[\\/]/).pop() || 'download';

  // eslint-disable-next-line no-control-regex
  const stripped = base.replace(/[\u0000-\u001f\u007f"\\]/g, '').trim();
  const ascii = stripped.replace(/[^\x20-\x7e]/g, '_') || 'download';
  const encoded = encodeURIComponent(stripped || 'download');

  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
