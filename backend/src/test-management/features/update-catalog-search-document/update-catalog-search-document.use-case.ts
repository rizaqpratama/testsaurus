import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogSearchDocument } from '../../public/catalog-search.types';

@Injectable()
export class UpdateCatalogSearchDocumentUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { document: CatalogSearchDocument; scope?: DatabaseTransactionScope }): Promise<void> {
    return this.transactions.within(input.scope, async () => {
      await this.source.query(
        `
      UPDATE test_cases SET
        fingerprint = $2,
        action_hashes = $3,
        search_vector =
          setweight(to_tsvector('english', $4), 'A') ||
          setweight(to_tsvector('english', $5), 'B') ||
          setweight(to_tsvector('english', $6), 'B') ||
          setweight(to_tsvector('english', $7), 'C') ||
          setweight(to_tsvector('english', $8), 'D')
      WHERE id = $1
      `,
        [input.document.id, input.document.fingerprint, input.document.actionHashes,
        input.document.text.scenario, input.document.text.when, input.document.text.then,
        input.document.text.given, input.document.text.tags],
      );
    });
  }
}
