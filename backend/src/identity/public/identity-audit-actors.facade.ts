import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { GetAuditActorsUseCase } from '../features/get-audit-actors/get-audit-actors.use-case';
import { IdentityAuditActorRecord } from './identity-directory.types';

/** Preserves the established non-secret actor response, separately from backup contacts. */
@Injectable()
export class IdentityAuditActorsFacade {
  constructor(private readonly actors: GetAuditActorsUseCase) {}
  actorsByIds(ids: number[], scope?: DatabaseTransactionScope): Promise<IdentityAuditActorRecord[]> {
    return this.actors.execute({ ids, scope });
  }
}
