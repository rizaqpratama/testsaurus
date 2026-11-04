import { Module } from '@nestjs/common';
import { IntelligenceProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { IdentityModule } from '../identity/identity.module';

@Module({ imports: [IdentityModule], providers: [IntelligenceProjectOwnershipAdapter] })
export class IntelligenceModule {}
