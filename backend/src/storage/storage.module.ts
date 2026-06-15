import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';
import { STORAGE_BUCKET } from './storage.tokens';

export { STORAGE_BUCKET } from './storage.tokens';

class BucketScopedStorageModule {}

@Module({
  imports: [ConfigModule],
  providers: [StorageService],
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
          useFactory: (config: ConfigService) => new StorageService(config, options.bucket),
          inject: [ConfigService],
        },
      ],
      exports: [options.provide],
    };
  }
}
