const INGEST_ARTIFACT_KEY =
  /^test-runs\/(\d+)\/ingests\/([^/]+)\/(\d+)\/(.+)$/;

/**
 * CI ingest keys embed `encodeURIComponent(idempotencyKey)` (e.g. `sha256%3A…`).
 * HTTP routers decode `%3A` to `:` before the handler runs, so lookups and S3
 * fetches must re-canonicalize to the stored form.
 */
export function canonicalArtifactStorageKey(requestKey: string): string {
  const match = INGEST_ARTIFACT_KEY.exec(requestKey);
  if (!match) return requestKey;
  const [, runId, ingestKey, itemId, source] = match;
  const canonicalIngest = ingestKey.includes('%') ? ingestKey : encodeURIComponent(ingestKey);
  const canonicalSource = source.includes('%') ? source : encodeURIComponent(source);
  return `test-runs/${runId}/ingests/${canonicalIngest}/${itemId}/${canonicalSource}`;
}
