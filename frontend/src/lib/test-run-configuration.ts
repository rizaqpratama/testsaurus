import type { Folder, TestCase } from '@/types';
import { testCasesApi } from '@/lib/api/test-cases';

export function flattenFolders(nodes: Folder[]): Folder[] {
  const result: Folder[] = [];
  const visit = (items: Folder[]) => items.forEach((item) => {
    result.push(item);
    if (item.children?.length) visit(item.children);
  });
  visit(nodes);
  return result;
}

export async function loadCasesByIds(ids: number[]): Promise<TestCase[]> {
  const uniqueIds = [...new Set(ids)];
  const cases: TestCase[] = [];
  for (let start = 0; start < uniqueIds.length; start += 20) {
    const batch = uniqueIds.slice(start, start + 20);
    const response = await Promise.all(batch.map((id) => testCasesApi.get(id)));
    cases.push(...response.map((entry) => entry.data));
  }
  return cases;
}
