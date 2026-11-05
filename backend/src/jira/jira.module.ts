import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { IdentityModule } from '../identity/identity.module';
import { JiraService } from './jira.service';

@Module({
  imports: [ConfigModule, IdentityModule],
  providers: [JiraService],
  exports: [JiraService],
})
export class JiraModule {}
