import { Cache } from '@nestjs/cache-manager';

/** Same invalidation as the dev Trash mutations: steps, metadata keys, generation and folder trees. */
export async function invalidateTrashCaches(cache: Cache, projectId: number, suiteIds: Set<number>): Promise<void> {
  await Promise.all([
    cache.del(`steps:${projectId}`),
    cache.del(`metadata-keys:${projectId}`),
    cache.set(`tc:gen:${projectId}`, Date.now(), 3_600_000),
    cache.del(`tree:${projectId}`),
    ...[...suiteIds].map((suiteId) => cache.del(`tree:${projectId}:${suiteId}`)),
  ]);
}
