import { Logger, NotFoundException } from '@nestjs/common';
import { EmbedMissingProjectTestCasesUseCase } from '../src/intelligence/features/embed-missing-project-test-cases/embed-missing-project-test-cases.use-case';
import { FindSimilarTestCasesUseCase } from '../src/intelligence/features/find-similar-test-cases/find-similar-test-cases.use-case';
import { ReembedProjectTestCasesUseCase } from '../src/intelligence/features/reembed-project-test-cases/reembed-project-test-cases.use-case';
import { SearchSemanticTestCasesUseCase } from '../src/intelligence/features/search-semantic-test-cases/search-semantic-test-cases.use-case';

describe('Intelligence catalog endpoint policies', () => {
  it('checks catalog existence before returning a disabled semantic result', async () => {
    const catalog = { runnableDefinitions: vi.fn().mockResolvedValue([]) };
    await expect(new FindSimilarTestCasesUseCase(catalog as any).execute({ id: 9, limit: 10 })).rejects.toThrow(NotFoundException);
    expect(catalog.runnableDefinitions).toHaveBeenCalledWith([9]);
  });

  it('returns no similar cases for a valid case when the provider is disabled', async () => {
    const catalog = { runnableDefinitions: vi.fn().mockResolvedValue([{ id: 9, projectId: 4 }]) };
    const semantic = { isEnabled: false, findSimilar: vi.fn() };
    await expect(new FindSimilarTestCasesUseCase(catalog as any, semantic as any).execute({ id: 9, limit: 10 })).resolves.toEqual([]);
    expect(semantic.findSimilar).not.toHaveBeenCalled();
  });

  it('retains blended similarity, clamps limits and tolerates similar-query failures', async () => {
    const catalog = { runnableDefinitions: vi.fn().mockResolvedValue([{ id: 9, projectId: 4 }]) };
    const semantic = { isEnabled: true, findSimilar: vi.fn().mockResolvedValue([{ testCase: { id: 11, similarity: 0.75 }, vectorScore: 0.9 }]) };
    const operation = new FindSimilarTestCasesUseCase(catalog as any, semantic as any);
    await expect(operation.execute({ id: 9, limit: 80 })).resolves.toEqual([{ id: 11, similarity: 0.75 }]);
    expect(semantic.findSimilar).toHaveBeenCalledWith(9, 4, 50);
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      semantic.findSimilar.mockRejectedValueOnce(new Error('semantic unavailable'));
      await expect(operation.execute({ id: 9, limit: 10 })).resolves.toEqual([]);
    } finally { log.mockRestore(); }
  });

  it('preserves trimmed semantic queries, hard filters and reported vector scores', async () => {
    const semantic = { isEnabled: true, search: vi.fn().mockResolvedValue([{ testCase: { id: 11, similarity: 0.7 }, vectorScore: 0.9 }]) };
    const operation = new SearchSemanticTestCasesUseCase(semantic as any);
    await expect(operation.execute({ projectId: 4, query: '  login  ', limit: 80, filters: { status: ['active'] } })).resolves.toEqual([{ id: 11, similarity: 0.9 }]);
    expect(semantic.search).toHaveBeenCalledWith({ query: 'login', projectId: 4, status: ['active'], topK: 50 });
  });

  it('keeps the existing disabled response for embedding commands without a provider', async () => {
    const expected = { total: 0, succeeded: 0, failed: 0, message: 'Embedding service not available' };
    await expect(new ReembedProjectTestCasesUseCase().execute({ projectId: 4 })).resolves.toEqual(expected);
    await expect(new EmbedMissingProjectTestCasesUseCase().execute({ projectId: 4 })).resolves.toEqual(expected);
  });
});
