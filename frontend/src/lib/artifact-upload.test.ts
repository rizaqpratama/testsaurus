import { describe, it, expect } from 'vitest';
import { ALLOWED_ARTIFACT_EXTENSIONS, ARTIFACT_ACCEPT_ATTR, validateArtifactFile } from './artifact-upload';

const makeFile = (name: string) => new File(['content'], name);

describe('validateArtifactFile', () => {
  it.each(ALLOWED_ARTIFACT_EXTENSIONS)('accepts files with extension %s', (ext) => {
    expect(validateArtifactFile(makeFile(`report${ext}`))).toBeNull();
  });

  it.each(['.html', '.htm', '.svg', '.js'])('rejects files with extension %s', (ext) => {
    expect(validateArtifactFile(makeFile(`poc${ext}`))).toMatch(/can't be uploaded/);
  });

  it('rejects a file with no extension', () => {
    expect(validateArtifactFile(makeFile('README'))).not.toBeNull();
  });

  it('is case-insensitive on extension', () => {
    expect(validateArtifactFile(makeFile('PHOTO.PNG'))).toBeNull();
    expect(validateArtifactFile(makeFile('POC.HTML'))).not.toBeNull();
  });
});

describe('ARTIFACT_ACCEPT_ATTR', () => {
  it('lists every allowed extension', () => {
    for (const ext of ALLOWED_ARTIFACT_EXTENSIONS) {
      expect(ARTIFACT_ACCEPT_ATTR).toContain(ext);
    }
  });
});
