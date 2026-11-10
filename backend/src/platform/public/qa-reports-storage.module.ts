import { Global, Module } from '@nestjs/common';
import { StorageModule } from './storage.module';
import { QA_REPORTS_STORAGE } from './storage.tokens';

const QaReportsBucketStorageModule = StorageModule.forBucket({
  bucket: 'qa-reports',
  provide: QA_REPORTS_STORAGE,
});

@Global()
@Module({
  imports: [QaReportsBucketStorageModule],
  exports: [QaReportsBucketStorageModule],
})
export class QaReportsStorageModule {}
