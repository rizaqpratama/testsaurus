import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogEmbeddingInput } from '../../public/catalog-search.types';

@Injectable()
export class GetCatalogEmbeddingInputUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { id: number; scope?: DatabaseTransactionScope }): Promise<CatalogEmbeddingInput | null> {
    return this.transactions.within(input.scope, async () => {
      const rows = await this.source.query<Array<{
        id: number; title: string; content: string; tag_names: string[] | null;
        metadata: Array<{ key: string; value: string }> | null; action_hashes: string[] | null;
      }>>(`SELECT tc.id, tc.title, tc.content, tc.action_hashes,
        array_to_json(array_agg(DISTINCT t.name) FILTER (WHERE t.id IS NOT NULL)) AS tag_names,
        json_agg(DISTINCT jsonb_build_object('key', tcm.key, 'value', tcm.value))
          FILTER (WHERE tcm.id IS NOT NULL) AS metadata
        FROM test_cases tc
        LEFT JOIN test_case_tags tct ON tct."testCaseId" = tc.id
        LEFT JOIN tags t ON t.id = tct."tagId"
        LEFT JOIN test_case_metadata tcm ON tcm."testCaseId" = tc.id
        WHERE tc.id = $1 GROUP BY tc.id`, [input.id]);
      const row = rows[0];
      return row ? {
        id: row.id, title: row.title, content: row.content,
        tagNames: row.tag_names ?? [], metadata: row.metadata ?? [], actionHashes: row.action_hashes
      } : null;
    });
  }
}
