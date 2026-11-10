import { BadRequestException } from '@nestjs/common';
import { IngestResultParsers } from './ingest-result-parsers';

describe('IngestResultParsers.parseReportsZip', () => {
  // The archive is parsed from the uploaded buffer alone, so no collaborators are touched.
  const parsers = new (IngestResultParsers as any)() as IngestResultParsers;

  it('rejects bytes that are not a ZIP as a client error', async () => {
    await expect(parsers.parseReportsZip(Buffer.from('PK not really a report archive'))).rejects.toThrow(
      new BadRequestException('The reports archive is not a valid ZIP file'),
    );
  });
});
