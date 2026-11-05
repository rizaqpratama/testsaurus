import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { Role } from '../../domain/role.entity';
@Injectable()
export class ListIdentityRoleNamesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  async execute(input: { scope?: DatabaseTransactionScope }): Promise<string[]> {
    return this.transactions.within(input.scope, async () => {
      return (await this.source.getRepository(Role).find({ select: ['name'] })).map(role => role.name);
    });
  }
}
