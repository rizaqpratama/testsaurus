import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface MetadataKeySuggestion { key: string; values: string[]; }
const METADATA_VALUE_SUGGESTION_LIMIT = 100;

@Injectable()
export class ListProjectMetadataKeysUseCase {
  constructor(private readonly dataSource: DataSource, @Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  /**
   * Distinct metadata keys in a project, each with the values recorded against
   * it, for the search dialog's filter autocomplete.
   *
   * Values are capped per key so one high-cardinality key (an id, a timestamp)
   * cannot bloat the payload — the control is a suggestion aid, not an
   * exhaustive list, and free text is always accepted.
   */
  async execute(input: { projectId: number }): Promise<MetadataKeySuggestion[]> {
    const { projectId } = input;
    const cacheKey = `metadata-keys:${projectId}`;
    const hit = await this.cache.get<MetadataKeySuggestion[]>(cacheKey);
    if (hit) return hit;

    const rows = await this.dataSource.query<{ key: string; value: string }[]>(
      `SELECT m."key" AS key, m."value" AS value
       FROM "test_case_metadata" m
       JOIN "test_cases" tc ON tc."id" = m."testCaseId"
       WHERE tc."projectId" = $1 AND tc."deletedAt" IS NULL
       GROUP BY m."key", m."value"
       ORDER BY m."key" ASC, m."value" ASC`,
      [projectId],
    );

    const byKey = new Map<string, string[]>();
    for (const row of rows) {
      const values = byKey.get(row.key) ?? [];
      if (values.length < METADATA_VALUE_SUGGESTION_LIMIT && row.value !== null) {
        values.push(row.value);
      }
      byKey.set(row.key, values);
    }

    const result = [...byKey.entries()].map(([key, values]) => ({ key, values }));
    await this.cache.set(cacheKey, result, 900_000);
    return result;
  }
}
