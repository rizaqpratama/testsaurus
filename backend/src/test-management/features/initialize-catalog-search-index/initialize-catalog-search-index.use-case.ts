import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';

@Injectable()
export class InitializeCatalogSearchIndexUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { scope?: DatabaseTransactionScope }): Promise<void> {
    return this.transactions.within(input.scope, async () => {
      // Add search_vector and fingerprint columns for hybrid search
      await this.source.query(`
        ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS search_vector TSVECTOR
      `);
      await this.source.query(`
        CREATE INDEX IF NOT EXISTS idx_test_cases_search_vector
          ON test_cases USING gin(search_vector)
      `);
      await this.source.query(`
        ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS fingerprint TEXT
      `);
      await this.source.query(`
        CREATE INDEX IF NOT EXISTS idx_test_cases_fingerprint
          ON test_cases(fingerprint)
      `);
      await this.source.query(`
        ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS action_hashes TEXT[] DEFAULT '{}'
      `);

    });
  }
}
