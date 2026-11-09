import { DataSource } from 'typeorm';
import { DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';

/** Intelligence-local coordination for catalog projections and owned vector reads. */
export async function readCatalogSnapshot<T>(source: DataSource, scopes: DatabaseTransactionScopes, read: () => Promise<T>): Promise<T> {
  const current = scopes.current();
  if (current) return scopes.within(current, read);
  return source.transaction('REPEATABLE READ', () => {
    const scope = scopes.current();
    if (!scope) throw new Error('Catalog projection read requires an active transaction scope');
    return scopes.within(scope, read);
  });
}
