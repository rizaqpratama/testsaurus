import { Module } from '@nestjs/common';
import { IdentityModule } from './identity/identity.module';
import { IntelligenceModule } from './intelligence/intelligence.module';
import { PlatformModule } from './platform/platform.module';
import { TestExecutionModule } from './test-execution/test-execution.module';
import { TestManagementModule } from './test-management/test-management.module';

@Module({
  imports: [PlatformModule, IdentityModule, TestManagementModule, TestExecutionModule, IntelligenceModule],
})
export class AppModule {}
