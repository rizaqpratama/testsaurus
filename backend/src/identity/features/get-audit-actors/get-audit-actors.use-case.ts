import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { auditActorData } from '../../domain/audit-actor-data';
import { User } from '../../domain/user.entity';
import { IdentityAuditActorRecord } from '../../public/identity-directory.types';

@Injectable()
export class GetAuditActorsUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  async execute(input: { ids: number[]; scope?: DatabaseTransactionScope }): Promise<IdentityAuditActorRecord[]> {
    return this.transactions.within(input.scope, async () =>
      (await this.source.getRepository(User).find({ where: { id: In(input.ids) } })).map(auditActorData));
  }
}
