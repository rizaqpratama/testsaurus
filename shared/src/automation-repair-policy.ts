const REDACTED = '[REDACTED]';

/** Return whether a value is a GitHub owner/repository pair. */
export function validRepairRepository(value: string): boolean {
  const parts = value.split('/');
  return parts.length === 2
    && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(parts[0])
    && /^[A-Za-z0-9_.-]{1,100}$/.test(parts[1])
    && !['.', '..'].includes(parts[1]) && !parts[1].endsWith('.git');
}

/** Remove credentials from worker reports before they are persisted or displayed. */
export function redactRepairText(value: string, maxLength = 12000, secrets: string[] = []): string {
  let text = String(value ?? '');

  // Known values must be removed before truncation so a secret near the end of a
  // long report cannot survive solely because it fell outside the retained slice.
  for (const secret of [...new Set(secrets)].filter(Boolean)) {
    text = text.split(secret).join(REDACTED);
  }

  // Keep assignment labels intact while replacing quoted and unquoted values.
  text = text.replace(
    /(\bauthorization\s*[:=]\s*bearer\s+)(?:"[^"]*"|'[^']*'|[^\s"']+)/gi,
    `$1${REDACTED}`,
  );
  text = text.replace(
    /((?:["']?(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret)["']?)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s"']+)/gi,
    `$1${REDACTED}`,
  );

  text = text.replace(
    /((?:["'](?:authorization|cookie|set-cookie)["'])\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s"']+)/gi,
    `$1${REDACTED}`,
  );

  // Common Cursor, GitHub, OpenAI, and AWS token formats in free-form logs/diffs.
  text = text.replace(/\b(?:crsr_[A-Za-z0-9_-]{10,}|gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16})\b/g, REDACTED);

  const limit = Math.max(0, Math.floor(maxLength));
  return text.slice(0, limit);
}
