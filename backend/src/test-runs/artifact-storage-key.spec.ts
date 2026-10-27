import { describe, it, expect } from 'vitest';
import { canonicalArtifactStorageKey } from './artifact-storage-key';

describe('canonicalArtifactStorageKey()', () => {
  it('re-encodes a decoded sha256 ingest idempotency segment', () => {
    const decoded =
      'test-runs/61/ingests/sha256:7fb7ff1c44ca7ad4a4b36ae00135a313dc6d53852c4ef49c0f8735bec0a1482c/27676919/39eb6506-attachment.txt';
    expect(canonicalArtifactStorageKey(decoded)).toBe(
      'test-runs/61/ingests/sha256%3A7fb7ff1c44ca7ad4a4b36ae00135a313dc6d53852c4ef49c0f8735bec0a1482c/27676919/39eb6506-attachment.txt',
    );
  });

  it('leaves an already-canonical ingest key unchanged', () => {
    const stored =
      'test-runs/61/ingests/sha256%3A7fb7ff1c44ca7ad4a4b36ae00135a313dc6d53852c4ef49c0f8735bec0a1482c/27676919/39eb6506-attachment.txt';
    expect(canonicalArtifactStorageKey(stored)).toBe(stored);
  });

  it('does not alter legacy manual upload keys', () => {
    const legacy = 'artifacts/abc-123.png';
    expect(canonicalArtifactStorageKey(legacy)).toBe(legacy);
  });
});
