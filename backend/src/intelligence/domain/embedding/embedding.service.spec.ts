import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope } from '../../../platform/public/database-transaction-scopes';
import { CatalogSearchFacade } from '../../../test-management/public/catalog-search.facade';
import { EMBEDDING_PROVIDER } from './embedding-provider.interface';
import { EmbeddingService } from './embedding.service';

describe('EmbeddingService.embedMissing', () => {
  let service: EmbeddingService;
  let catalog: { indexTargets: ReturnType<typeof vi.fn> };
  let dataSource: { query: ReturnType<typeof vi.fn> };

  /** Flips the private boot-time flag without running the pgvector DDL. */
  const enable = (on: boolean) =>
    Object.defineProperty(service, 'vectorEnabled', { value: on, writable: true });

  beforeEach(async () => {
    dataSource = { query: vi.fn().mockResolvedValue([]) };
    catalog = { indexTargets: vi.fn().mockResolvedValue([]) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmbeddingService,
        { provide: CatalogSearchFacade, useValue: catalog },
        { provide: DATABASE_TRANSACTION_SCOPES, useValue: { current: () => ({} as DatabaseTransactionScope), within: (_scope: unknown, work: () => Promise<any>) => work() } },
        { provide: DataSource, useValue: dataSource },
        { provide: EMBEDDING_PROVIDER, useValue: { embed: vi.fn() } },
        { provide: CACHE_MANAGER, useValue: { get: vi.fn(), set: vi.fn(), del: vi.fn() } },
      ],
    }).compile();

    service = module.get(EmbeddingService);
    enable(true);
  });

  it('does nothing when embedding is disabled', async () => {
    enable(false);

    await expect(service.embedMissing(1)).resolves.toEqual({ total: 0, succeeded: 0, failed: 0 });
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('selects only rows with no embedding, scoped to the project', async () => {
    await service.embedMissing(7);

    expect(catalog.indexTargets).toHaveBeenCalledWith(7, expect.anything());
    const [sql, params] = dataSource.query.mock.calls[0];
    expect(String(sql)).toContain('FROM test_case_embeddings');
    expect(String(sql)).not.toContain('test_cases');
    expect(params).toEqual([[]]);
  });

  it('sweeps every project when no id is given', async () => {
    await service.embedMissing();

    expect(catalog.indexTargets).toHaveBeenCalledWith(undefined, expect.anything());
  });

  it('reports per-row failures without aborting the batch', async () => {
    catalog.indexTargets.mockResolvedValueOnce([1, 2, 3]);
    const embedOne = vi
      .spyOn(service as unknown as { embedOne: (id: number) => Promise<void> }, 'embedOne')
      .mockImplementation(async (id: number) => {
        if (id === 2) throw new Error('provider returned null');
      });

    await expect(service.embedMissing(7)).resolves.toEqual({ total: 3, succeeded: 2, failed: 1 });
    expect(embedOne).toHaveBeenCalledTimes(3);
  });
});
