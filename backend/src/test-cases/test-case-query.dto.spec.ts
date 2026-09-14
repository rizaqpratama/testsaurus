import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { TestCaseQueryDto } from './dto/test-case-query.dto';

/**
 * Query params always reach the DTO as strings (or arrays of strings), so these
 * cases pin down the wire format `frontend/src/lib/api/client.ts` produces.
 */
const parse = (raw: Record<string, unknown>) => plainToInstance(TestCaseQueryDto, raw);

describe('TestCaseQueryDto', () => {
  describe('metadata', () => {
    it('parses a JSON-encoded array of filters', async () => {
      const dto = parse({ metadata: '[{"key":"env","value":"prod"}]' });

      expect(await validate(dto)).toEqual([]);
      expect(dto.metadata).toEqual([{ key: 'env', value: 'prod' }]);
    });

    it('parses multiple filters from a single JSON param', async () => {
      const dto = parse({
        metadata: '[{"key":"env","value":"prod"},{"key":"team","value":"qa"}]',
      });

      expect(await validate(dto)).toEqual([]);
      expect(dto.metadata).toEqual([
        { key: 'env', value: 'prod' },
        { key: 'team', value: 'qa' },
      ]);
    });

    it('parses a repeated key carrying one JSON object each', async () => {
      const dto = parse({
        metadata: ['{"key":"env","value":"prod"}', '{"key":"team","value":"qa"}'],
      });

      expect(await validate(dto)).toEqual([]);
      expect(dto.metadata).toEqual([
        { key: 'env', value: 'prod' },
        { key: 'team', value: 'qa' },
      ]);
    });

    it('accepts an already-structured array', async () => {
      const dto = parse({ metadata: [{ key: 'env', value: 'prod' }] });

      expect(await validate(dto)).toEqual([]);
      expect(dto.metadata).toEqual([{ key: 'env', value: 'prod' }]);
    });

    it('rejects a non-JSON string rather than dropping the filter', async () => {
      const errors = await validate(parse({ metadata: '[object Object]' }));

      expect(errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'metadata' })]),
      );
    });

    it('rejects JSON that is missing key/value', async () => {
      const errors = await validate(parse({ metadata: '[{"key":"env"}]' }));

      expect(errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'metadata' })]),
      );
    });

    it('is optional', async () => {
      expect(await validate(parse({ q: 'login' }))).toEqual([]);
    });
  });

  describe('tags', () => {
    it('wraps a single tag into an array', async () => {
      const dto = parse({ tags: 'smoke' });

      expect(await validate(dto)).toEqual([]);
      expect(dto.tags).toEqual(['smoke']);
    });

    it('keeps multiple tags as-is', async () => {
      const dto = parse({ tags: ['smoke', 'regression'] });

      expect(await validate(dto)).toEqual([]);
      expect(dto.tags).toEqual(['smoke', 'regression']);
    });
  });

  describe('other filters', () => {
    it('coerces numeric params and the isEmbedded flag', async () => {
      const dto = parse({ projectId: '3', folderId: '7', isEmbedded: 'true', page: '2' });

      expect(await validate(dto)).toEqual([]);
      expect(dto.projectId).toBe(3);
      expect(dto.folderId).toBe(7);
      expect(dto.isEmbedded).toBe(true);
      expect(dto.page).toBe(2);
    });

    it('rejects an unknown status', async () => {
      const errors = await validate(parse({ status: 'archived' }));

      expect(errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'status' })]),
      );
    });
  });

  describe('multi-valued state filters', () => {
    // These became arrays; every pre-existing caller sends a bare string.
    it.each(['status', 'priority', 'automationTestCoverage'] as const)(
      'wraps a lone %s into an array so single-valued callers keep working',
      async (field) => {
        const value = { status: 'active', priority: 'high', automationTestCoverage: 'auto' }[field];
        const dto = parse({ [field]: value });

        expect(await validate(dto)).toEqual([]);
        expect(dto[field]).toEqual([value]);
      },
    );

    it('accepts several values from a repeated query key', async () => {
      const dto = parse({ status: ['active', 'draft'], priority: ['critical', 'high', 'medium'] });

      expect(await validate(dto)).toEqual([]);
      expect(dto.status).toEqual(['active', 'draft']);
      expect(dto.priority).toEqual(['critical', 'high', 'medium']);
    });

    it('accepts every automation coverage value', async () => {
      const dto = parse({
        automationTestCoverage: ['manual', 'auto', 'modified', 'stale', 'skipped', 'other'],
      });

      expect(await validate(dto)).toEqual([]);
    });

    it('rejects an unknown value inside the array', async () => {
      const errors = await validate(parse({ priority: ['high', 'urgent'] }));

      expect(errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'priority' })]),
      );
    });

    it('rejects an unknown automation coverage', async () => {
      const errors = await validate(parse({ automationTestCoverage: ['partial'] }));

      expect(errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ property: 'automationTestCoverage' }),
        ]),
      );
    });
  });

  describe('sorting', () => {
    it('accepts every named sort field and both directions', async () => {
      for (const sortBy of ['sequence', 'title', 'status', 'priority', 'coverage']) {
        expect(await validate(parse({ sortBy, sortDir: 'asc' }))).toEqual([]);
        expect(await validate(parse({ sortBy, sortDir: 'desc' }))).toEqual([]);
      }
    });

    it('rejects an unknown sort field — it would otherwise reach the ORDER BY', async () => {
      const errors = await validate(parse({ sortBy: 'updatedAt' }));

      expect(errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'sortBy' })]),
      );
    });

    it('rejects an unknown direction', async () => {
      const errors = await validate(parse({ sortBy: 'title', sortDir: 'down' }));

      expect(errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'sortDir' })]),
      );
    });
  });
});
