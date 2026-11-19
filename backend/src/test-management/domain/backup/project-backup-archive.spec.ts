import { BadRequestException } from '@nestjs/common';
import JSZip = require('jszip');
import { ProjectBackupArchive } from './project-backup-archive';

describe('ProjectBackupArchive.loadBundle', () => {
  // loadBundle only reads the uploaded buffer, so none of the collaborators are touched.
  const archive = new (ProjectBackupArchive as any)() as ProjectBackupArchive;

  it('rejects bytes that are not a ZIP as a client error', async () => {
    await expect(archive.loadBundle(Buffer.from('PK invalid truncated archive'))).rejects.toThrow(
      new BadRequestException('Backup file is not a valid ZIP archive'),
    );
  });

  it('rejects a ZIP whose manifest is not JSON as a client error', async () => {
    const zip = new JSZip();
    zip.file('manifest.json', '{ not json');
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    await expect(archive.loadBundle(buffer)).rejects.toThrow(new BadRequestException('Backup ZIP has unreadable manifest.json'));
  });
});
