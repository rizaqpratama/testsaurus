import { Test } from '@nestjs/testing';
import { StorageModule } from '../public/storage.module';
import { StorageService } from '../public/storage.service';
import { S3StorageService } from './s3-storage.service';

describe('StorageModule', () => {
  it('resolves the public storage capability to the S3 adapter', async () => {
    const module = await Test.createTestingModule({ imports: [StorageModule] }).compile();
    expect(module.get(StorageService)).toBeInstanceOf(S3StorageService);
    await module.close();
  });
});
