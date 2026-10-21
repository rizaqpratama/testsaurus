import { createHash } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Excerpts are navigation aids; the full redacted evidence remains readable. */
export function evidenceExcerpt(value, limit = 2000) {
  const text = String(value ?? '');
  if (text.length <= limit) return text;
  const head = Math.floor(limit * 0.75), tail = limit - head;
  return `${text.slice(0, head)}\n[excerpt: characters ${head}–${text.length - tail} omitted; read the evidence file]\n${text.slice(-tail)}`;
}

export async function prepareCaseContext(candidate, failures, redact, reviewed = []) {
  const directory = join(candidate, '.repair-context');
  await mkdir(directory, { recursive: true });
  const compact = [];
  for (const failure of failures) {
    const path = `.repair-context/case-${failure.itemId}.json`;
    await writeFile(join(candidate, path), redact(JSON.stringify(failure), 500_000), { mode: 0o444 });
    compact.push({ ...failure, evidencePath: path,
      errorLog: evidenceExcerpt(failure.errorLog),
      errorStack: failure.errorStack === failure.errorLog ? '[Identical to errorLog]' : evidenceExcerpt(failure.errorStack),
      attachments: Array.isArray(failure.attachments) ? failure.attachments.map(({ id, name, mimeType }) => ({ id, name, mimeType })) : [],
    });
  }
  const hints = new Set(reviewed.flatMap(finding => finding.triage?.sourceReferences ?? []).map(ref => ref.path));
  const stacks = failures.map(failure => `${failure.errorLog ?? ''}\n${failure.errorStack ?? ''}`).join('\n');
  for (const match of stacks.matchAll(/(?:src|tests)\/[A-Za-z0-9_./-]+\.(?:py|ts|tsx|js|feature)/g)) hints.add(match[0]);
  const paths = []; let visited = 0;
  async function walk(root, depth = 0) {
    if (depth > 12 || visited > 10_000) return;
    for (const entry of await readdir(join(candidate, root), { withFileTypes: true }).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error))) {
      if (++visited > 10_000) break;
      if (entry.name.startsWith('.') || ['node_modules','__pycache__','venv'].includes(entry.name)) continue;
      const path = `${root}/${entry.name}`;
      if (entry.isDirectory()) await walk(path, depth + 1);
      else if (entry.isFile() && (hints.has(path) || [...hints].some(hint => path.endsWith(hint.split('/').pop())))) paths.push(path);
    }
  }
  await walk('src'); await walk('tests');
  return { failures: compact, sourceIndex: [...new Set(paths)].slice(0, 80) };
}

export function compactHistory(history = []) {
  const seen = new Map();
  return history.map(entry => ({ ...entry, ...Object.fromEntries(['errorLog','errorStack'].map(key => {
    if (!entry[key]) return [key, null];
    const hash = createHash('sha256').update(entry[key]).digest('hex');
    const prior = seen.get(hash);
    if (prior) return [key, `[Same text as history ${prior}]`];
    seen.set(hash, `${entry.executionId}/${entry.refId}/${key}`);
    return [key, evidenceExcerpt(entry[key], 500)];
  })) }));
}
