import { Cache } from '@nestjs/cache-manager';

export async function bumpTestCaseGeneration(cache: Cache, projectId: number): Promise<void> {
  await cache.set(`tc:gen:${projectId}`, Date.now(), 3_600_000);
}

export async function invalidateTestCaseCaches(cache: Cache, projectId: number): Promise<void> {
  await Promise.all([
    cache.del(`steps:${projectId}`),
    cache.del(`metadata-keys:${projectId}`),
    bumpTestCaseGeneration(cache, projectId),
  ]);
}
