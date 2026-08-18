import { BadRequestException } from '@nestjs/common';
import {
  assertArtifactFileAllowed,
  isInlineSafeExtension,
  resolveSafeContentType,
  safeDownloadFilename,
} from './artifact-upload-policy';

describe('assertArtifactFileAllowed', () => {
  it.each([
    ['photo.png', 'image/png'],
    ['photo.jpg', 'image/jpeg'],
    ['photo.jpeg', 'image/jpeg'],
    ['doc.pdf', 'application/pdf'],
    ['notes.txt', 'text/plain'],
    ['data.json', 'application/json'],
    ['data.xml', 'text/xml'],
    ['data.xml', 'application/xml'],
    ['data.csv', 'text/csv'],
  ])('accepts %s with mimetype %s', (name, mime) => {
    expect(() => assertArtifactFileAllowed(name, mime)).not.toThrow();
  });

  it.each([
    ['poc.html', 'text/html'],
    ['poc.htm', 'text/html'],
    ['poc.svg', 'image/svg+xml'],
    ['poc.js', 'text/javascript'],
    ['poc.js', 'application/javascript'],
  ])('rejects blocked extension %s (%s)', (name, mime) => {
    expect(() => assertArtifactFileAllowed(name, mime)).toThrow(BadRequestException);
  });

  it('rejects an unknown extension', () => {
    expect(() => assertArtifactFileAllowed('archive.zip', 'application/zip')).toThrow(BadRequestException);
  });

  it('rejects a file with no extension', () => {
    expect(() => assertArtifactFileAllowed('README', 'text/plain')).toThrow(BadRequestException);
  });

  it('rejects a safe extension paired with a spoofed dangerous mimetype', () => {
    expect(() => assertArtifactFileAllowed('evil.png', 'text/html')).toThrow(BadRequestException);
  });

  it('rejects a blocked extension paired with a spoofed safe mimetype', () => {
    expect(() => assertArtifactFileAllowed('evil.html', 'image/png')).toThrow(BadRequestException);
  });

  it('is case-insensitive on extension', () => {
    expect(() => assertArtifactFileAllowed('PHOTO.PNG', 'image/png')).not.toThrow();
    expect(() => assertArtifactFileAllowed('POC.HTML', 'text/html')).toThrow(BadRequestException);
  });
});

describe('resolveSafeContentType', () => {
  it.each([
    ['some-uuid.png', 'image/png'],
    ['some-uuid.jpg', 'image/jpeg'],
    ['some-uuid.jpeg', 'image/jpeg'],
    ['some-uuid.pdf', 'application/pdf'],
    ['some-uuid.txt', 'text/plain; charset=utf-8'],
    ['some-uuid.json', 'application/json; charset=utf-8'],
    ['some-uuid.xml', 'application/xml; charset=utf-8'],
    ['some-uuid.csv', 'text/csv; charset=utf-8'],
  ])('maps %s to %s', (key, expected) => {
    expect(resolveSafeContentType(key)).toBe(expected);
  });

  it.each(['some-uuid.html', 'some-uuid.svg', 'some-uuid.js', 'some-uuid', 'some-uuid.exe'])(
    'falls back to application/octet-stream for %s',
    (key) => {
      expect(resolveSafeContentType(key)).toBe('application/octet-stream');
    },
  );
});

describe('isInlineSafeExtension', () => {
  it('is true for the safe-render allowlist', () => {
    expect(isInlineSafeExtension('key.png')).toBe(true);
    expect(isInlineSafeExtension('key.pdf')).toBe(true);
  });

  it('is false for anything outside the allowlist, including blocked types', () => {
    expect(isInlineSafeExtension('key.html')).toBe(false);
    expect(isInlineSafeExtension('key.svg')).toBe(false);
    expect(isInlineSafeExtension('key')).toBe(false);
  });
});

describe('safeDownloadFilename', () => {
  it('returns the basename of the object key', () => {
    expect(safeDownloadFilename('abc-123.png')).toBe('abc-123.png');
    expect(safeDownloadFilename('nested/abc-123.png')).toBe('abc-123.png');
  });
});
