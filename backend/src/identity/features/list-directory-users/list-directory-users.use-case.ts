import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { directoryUser } from '../../domain/directory-user';
import { User } from '../../domain/user.entity';
import { IdentityDirectoryUser } from '../../public/identity-directory.types';
@Injectable()
export class ListDirectoryUsersUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) {}
  async execute(input: { selection: { ids: number[] } | { emails: string[] }; scope?: DatabaseTransactionScope }): Promise<IdentityDirectoryUser[]> {
    return this.transactions.within(input.scope, async () => {
      const selection = input.selection;
      const where = 'ids' in selection ? { id: In(selection.ids) } : { email: In(selection.emails) };
      return (await this.source.getRepository(User).find({ where })).map(directoryUser);
    });
  }
}
