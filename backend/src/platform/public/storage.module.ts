import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';
import { S3StorageService } from '../storage/s3-storage.service';
import { STORAGE_BUCKET } from './storage.tokens';

export { STORAGE_BUCKET } from './storage.tokens';

class BucketScopedStorageModule {}

@Module({
  imports: [ConfigModule],
  providers: [{ provide: StorageService, useClass: S3StorageService }],
  exports: [StorageService],
})
export class StorageModule {
  static forBucket(options: { bucket: string; provide: string | symbol }): DynamicModule {
    return {
      module: BucketScopedStorageModule,
      imports: [ConfigModule],
      providers: [
        {
          provide: options.provide,
          useFactory: (config: ConfigService) => new S3StorageService(config, options.bucket),
          inject: [ConfigService],
        },
      ],
      exports: [options.provide],
    };
  }
}
