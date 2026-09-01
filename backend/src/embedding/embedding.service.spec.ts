import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { EmbeddingService } from './embedding.service';
import { EMBEDDING_PROVIDER } from './embedding-provider.interface';

describe('EmbeddingService.embedMissing', () => {
  let service: EmbeddingService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  /** Flips the private boot-time flag without running the pgvector DDL. */
  const enable = (on: boolean) =>
    Object.defineProperty(service, 'vectorEnabled', { value: on, writable: true });

  beforeEach(async () => {
    dataSource = { query: vi.fn().mockResolvedValue([]) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmbeddingService,
        { provide: DataSource, useValue: dataSource },
        { provide: EMBEDDING_PROVIDER, useValue: { embed: vi.fn() } },
        { provide: CACHE_MANAGER, useValue: { get: vi.fn(), set: vi.fn(), del: vi.fn() } },
      ],
    }).compile();

    service = module.get(EmbeddingService);
    enable(true);
  });

  it('probes schema and does not run DDL on boot', async () => {
    const provider = { embed: vi.fn(), isReady: true };
    dataSource.query.mockResolvedValueOnce([{ extname: 'vector' }]).mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmbeddingService,
        { provide: DataSource, useValue: dataSource },
        { provide: EMBEDDING_PROVIDER, useValue: provider },
        { provide: CACHE_MANAGER, useValue: { get: vi.fn(), set: vi.fn(), del: vi.fn() } },
      ],
    }).compile();

    const booting = module.get(EmbeddingService);
    await booting.onModuleInit();

    const sql = dataSource.query.mock.calls.map((c) => String(c[0])).join('\n');
    expect(sql).not.toMatch(/CREATE\s+(TABLE|EXTENSION|INDEX)/i);
    expect(sql).not.toMatch(/ALTER TABLE/i);
    expect(sql).toContain('test_case_embeddings');
  });

  it('does nothing when embedding is disabled', async () => {
    enable(false);

    await expect(service.embedMissing(1)).resolves.toEqual({ total: 0, succeeded: 0, failed: 0 });
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('selects only rows with no embedding, scoped to the project', async () => {
    await service.embedMissing(7);

    const [sql, params] = dataSource.query.mock.calls[0];
    // An inner join in the search means an unembedded case is invisible; this
    // is the set that needs closing, not the whole project.
    expect(String(sql)).toContain('LEFT JOIN test_case_embeddings');
    expect(String(sql)).toContain('e.test_case_id IS NULL');
    expect(params).toEqual([7]);
  });

  it('sweeps every project when no id is given', async () => {
    await service.embedMissing();

    const [sql, params] = dataSource.query.mock.calls[0];
    expect(String(sql)).toContain('$1::int IS NULL OR tc."projectId" = $1');
    expect(params).toEqual([null]);
  });

  it('reports per-row failures without aborting the batch', async () => {
    dataSource.query.mockResolvedValueOnce([{ id: 1 }, { id: 2 }, { id: 3 }]);
    const embedOne = vi
      .spyOn(service as unknown as { embedOne: (id: number) => Promise<void> }, 'embedOne')
      .mockImplementation(async (id: number) => {
        if (id === 2) throw new Error('provider returned null');
      });

    await expect(service.embedMissing(7)).resolves.toEqual({ total: 3, succeeded: 2, failed: 1 });
    expect(embedOne).toHaveBeenCalledTimes(3);
  });
});
