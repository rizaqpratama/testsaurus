import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Each diagnosis batch gets only its own evidence, including on a reused workspace. */
export async function prepareEvidence(candidate, evidence, redact) {
  const directory = join(candidate, '.repair-evidence');
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { mode: 0o755 });
  const images = [];
  const text = [];
  const imageAttachments = [];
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
      text.push({ id: attachment.id, itemId: attachment.itemId, name: attachment.name, mimeType: attachment.mimeType, content: redact(attachment.content, 64000) });
    }
  }
  evidence.attachments = text;
  evidence.imageAttachments = imageAttachments;
  return images;
}
