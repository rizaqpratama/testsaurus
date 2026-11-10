import { Repository } from 'typeorm';
import { Folder } from './folder.entity';

/** Ids of every folder below `rootId`, breadth first. */
export async function collectDescendantFolderIds(repo: Repository<Folder>, projectId: number, rootId: number): Promise<number[]> {
  const folders = await repo.find({
    where: { projectId },
    select: ['id', 'parentId'],
  });
  const childrenByParent = new Map<number, number[]>();
  for (const folder of folders) {
    if (folder.parentId == null) continue;
    const existing = childrenByParent.get(folder.parentId) ?? [];
    existing.push(folder.id);
    childrenByParent.set(folder.parentId, existing);
  }
  const descendants: number[] = [];
  const queue = [...(childrenByParent.get(rootId) ?? [])];
  while (queue.length > 0) {
    const current = queue.shift()!;
    descendants.push(current);
    const children = childrenByParent.get(current);
    if (children?.length) {
      queue.push(...children);
    }
  }
  return descendants;
}
