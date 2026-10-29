import { tagsApi } from '@/lib/api/tags';
import { TAG_COLORS } from '@/lib/tag-colors';
import type { Tag } from '@/types';

export function tagColorForName(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) & 0xffffffff;
  return TAG_COLORS[Math.abs(hash) % TAG_COLORS.length];
}

/** Find or create a tag by name, mutating `cache` with newly created tags. */
export async function resolveImportTag(name: string, projectId: number, cache: Tag[]): Promise<Tag> {
  const existing = cache.find((tag) => tag.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const res = await tagsApi.create(projectId, { name, color: tagColorForName(name) });
  cache.push(res.data);
  return res.data;
}
