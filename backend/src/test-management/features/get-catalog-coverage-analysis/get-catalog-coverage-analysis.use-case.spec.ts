import { DataSource } from 'typeorm';
import { GetCatalogCoverageAnalysisUseCase } from './get-catalog-coverage-analysis.use-case';

describe('Catalog coverage analysis evidence', () => {
  it('binds the same population and reference scope while keeping query text parameterized', async () => {
    const query = vi.fn().mockResolvedValueOnce([{ category: 'auto', count: 3 }]).mockResolvedValueOnce([{ id: 7 }]);
    const operation = new GetCatalogCoverageAnalysisUseCase({ query } as unknown as DataSource);
    expect(await operation.execute({ projectId: 4, folderId: 8, tagIds: [2], query: 'Recovery' })).toEqual({
      population: [{ category: 'auto', count: 3 }], references: [{ id: 7 }],
    });
    expect(query.mock.calls[0][0]).toContain('FROM test_case_tags tct');
    expect(query.mock.calls[0][1]).toEqual([4, 8, [2]]);
    expect(query.mock.calls[1][1]).toEqual([4, 8, [2], '%Recovery%']);
  });
  it('preserves reference lookup after a population source failure without inventing zero totals', async () => {
    const query = vi.fn().mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce([{ id: 7 }]);
    const operation = new GetCatalogCoverageAnalysisUseCase({ query } as unknown as DataSource);
    expect(await operation.execute({ projectId: 4, query: '' })).toEqual({ population: undefined, references: [{ id: 7 }] });
  });
  it('preserves population data when only the reference query fails', async () => {
    const query = vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Unavailable'));
    const operation = new GetCatalogCoverageAnalysisUseCase({ query } as unknown as DataSource);
    expect(await operation.execute({ projectId: 4, query: '' })).toEqual({ population: [], references: [] });
  });
});
