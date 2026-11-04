import { Module } from '@nestjs/common';
import { ExecutionProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { IdentityModule } from '../identity/identity.module';

@Module({ imports: [IdentityModule], providers: [ExecutionProjectOwnershipAdapter] })
export class TestExecutionModule {}
