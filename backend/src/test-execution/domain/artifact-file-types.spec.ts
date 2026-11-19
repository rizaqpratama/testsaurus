import { describe, it, expect } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import {
  assertAllowedArtifactUpload,
  canonicalArtifactMimeType,
  contentDispositionHeader,
  resolveServedFile,
  ALLOWED_ARTIFACT_EXTENSIONS,
  MAX_ARTIFACT_UPLOAD_BYTES,
} from './artifact-file-types';

describe('assertAllowedArtifactUpload()', () => {
  it('accepts the allowlisted types', () => {
    for (const ext of ALLOWED_ARTIFACT_EXTENSIONS) {
      expect(() => assertAllowedArtifactUpload({ originalname: `report${ext}`, size: 10 })).not.toThrow();
    }
  });

  it('rejects executable and scriptable types', () => {
    for (const name of ['x.html', 'x.htm', 'x.svg', 'x.js', 'x.sh', 'x.exe', 'x.php']) {
      expect(() => assertAllowedArtifactUpload({ originalname: name, size: 10 })).toThrow(BadRequestException);
    }
  });

  it('rejects a file with no extension', () => {
    expect(() => assertAllowedArtifactUpload({ originalname: 'screenshot', size: 10 })).toThrow(BadRequestException);
  });

  it('is case-insensitive about the extension', () => {
    expect(() => assertAllowedArtifactUpload({ originalname: 'SHOT.PNG', size: 10 })).not.toThrow();
  });

  it('only trusts the final extension, not an earlier one', () => {
    expect(() => assertAllowedArtifactUpload({ originalname: 'payload.png.html', size: 10 })).toThrow(
      BadRequestException,
    );
  });

  it('rejects a file over the size cap', () => {
    expect(() =>
      assertAllowedArtifactUpload({ originalname: 'big.png', size: MAX_ARTIFACT_UPLOAD_BYTES + 1 }),
    ).toThrow(BadRequestException);
  });
});

describe('resolveServedFile()', () => {
  it('serves allowlisted images inline with their real type', () => {
    expect(resolveServedFile('abc.png')).toEqual({ contentType: 'image/png', inline: true });
    expect(resolveServedFile('abc.JPEG')).toEqual({ contentType: 'image/jpeg', inline: true });
  });

  it('forces every non-image type to download opaquely', () => {
    for (const key of ['a.pdf', 'a.json', 'a.xml', 'a.txt', 'a.csv', 'a.log', 'a.zip']) {
      expect(resolveServedFile(key)).toEqual({ contentType: 'application/octet-stream', inline: false });
    }
  });

  it('never serves a scriptable type inline, even for objects already in the bucket', () => {
    // Pre-existing uploads and CI-ingested Allure attachments bypass the upload
    // allowlist, so the serve side has to neutralise them on its own.
    for (const key of ['legacy.html', 'legacy.svg', 'legacy.js', 'no-extension']) {
      const served = resolveServedFile(key);
      expect(served.inline).toBe(false);
      expect(served.contentType).toBe('application/octet-stream');
    }
  });
});

describe('canonicalArtifactMimeType()', () => {
  it('maps accepted extensions and rejects the rest', () => {
    expect(canonicalArtifactMimeType('a.png')).toBe('image/png');
    expect(canonicalArtifactMimeType('a.pdf')).toBe('application/pdf');
    expect(canonicalArtifactMimeType('a.html')).toBeNull();
  });
});

describe('contentDispositionHeader()', () => {
  it('marks images inline and everything else an attachment', () => {
    expect(contentDispositionHeader(true, 'shot.png')).toContain('inline;');
    expect(contentDispositionHeader(false, 'report.pdf')).toContain('attachment;');
  });

  it('strips CR/LF and quotes so a filename cannot forge a header', () => {
    const header = contentDispositionHeader(false, 'evil"\r\nSet-Cookie: a=b.pdf');
    expect(header).not.toContain('\r');
    expect(header).not.toContain('\n');
    // The quote is gone, so the filename cannot terminate early and inject a
    // second header — what survives is one inert filename value.
    expect(header).not.toContain('evil"');
    const quoted = header.slice('attachment; filename="'.length, header.indexOf('"; filename*='));
    expect(quoted).not.toContain('"');
    expect(quoted).toBe('evilSet-Cookie: a=b.pdf');
    expect(header.startsWith('attachment; filename="')).toBe(true);
  });

  it('drops any directory component', () => {
    expect(contentDispositionHeader(false, '../../etc/passwd.txt')).toContain('filename="passwd.txt"');
  });

  it('keeps non-ascii names via the RFC 5987 form', () => {
    const header = contentDispositionHeader(false, 'laporan-ujian-测试.pdf');
    expect(header).toContain("filename*=UTF-8''");
    expect(header).toContain('%E6%B5%8B%E8%AF%95');
  });

  it('falls back to a safe name when nothing usable remains', () => {
    expect(contentDispositionHeader(false, '')).toContain('filename="download"');
  });
});
