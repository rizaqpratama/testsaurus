import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { evidenceExcerpt, compactHistory } from './investigation-context.mjs';

/** Each diagnosis batch gets only its own evidence, including on a reused workspace. */
export async function prepareEvidence(candidate, evidence, redact) {
  const directory = join(candidate, '.repair-evidence');
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { mode: 0o755 });
  const contextDirectory = join(candidate, '.repair-context');
  await rm(contextDirectory, { recursive: true, force: true });
  await mkdir(contextDirectory, { mode: 0o755 });
  const images = [];
  const text = [];
  const imageAttachments = [];
  const seen = new Map();
  for (const attachment of (evidence.attachments ?? []).slice(0, 20)) {
    if (!Number.isInteger(attachment.id) || !Number.isInteger(attachment.itemId)) throw new Error('Invalid attachment identity');
    const imageExtension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[attachment.mimeType];
    if (attachment.encoding === 'base64' && imageExtension && images.length < 6) {
      const path = join(directory, `attachment-${attachment.id}.${imageExtension}`);
      const bytes = Buffer.from(attachment.content, 'base64');
      if (bytes.length > 2000000) throw new Error('Evidence attachment exceeds its size limit');
      await writeFile(path, bytes, { mode: 0o444 });
      images.push(path);
      imageAttachments.push({ id: attachment.id, itemId: attachment.itemId, name: attachment.name, mimeType: attachment.mimeType, path });
    } else if (attachment.encoding === 'utf8') {
      const content = redact(attachment.fullContent ?? attachment.content, 2_000_000);
      const path = `.repair-context/attachment-${attachment.id}.txt`;
      await writeFile(join(candidate, path), content, { mode: 0o444 });
      const checksum = createHash('sha256').update(content).digest('hex');
      const duplicate = seen.get(checksum);
      text.push({ id: attachment.id, itemId: attachment.itemId, name: attachment.name, mimeType: attachment.mimeType,
        path, sha256: checksum, characters: content.length,
        content: duplicate ? `[Identical to attachment #${duplicate}; full evidence retained at path]` : evidenceExcerpt(content),
      });
      seen.set(checksum, attachment.id);
    }
  }
  evidence.attachments = text;
  evidence.imageAttachments = imageAttachments;
  if (evidence.history) {
    await writeFile(join(contextDirectory, 'history.json'), redact(JSON.stringify(evidence.history), 500_000), { mode: 0o444 });
    evidence.history = compactHistory(evidence.history);
    evidence.historyPath = '.repair-context/history.json';
  }
  return images;
}
