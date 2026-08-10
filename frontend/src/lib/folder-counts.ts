import type { Folder } from '@/types';

/**
 * Roll per-folder test-case counts up the tree.
 *
 * `GET /projects/:id/folders/test-case-counts` returns *direct* counts — the
 * cases whose `folderId` is that folder. A parent holding hundreds of scenarios
 * across its children reads as empty, which is why every folder row wants the
 * total instead.
 *
 * @param folders roots of the folder tree, each with nested `children`
 * @param direct  folderId -> direct count; folders absent from it count as 0
 * @returns folderId -> that folder's own cases plus every descendant's
 */
export function rollUpFolderCounts(
  folders: Folder[],
  direct: Record<number, number>,
): Record<number, number> {
  const totals: Record<number, number> = {};

  const walk = (folder: Folder): number => {
    const own = direct[folder.id] ?? 0;
    const total = (folder.children ?? []).reduce((sum, child) => sum + walk(child), own);
    totals[folder.id] = total;
    return total;
  };

  folders.forEach(walk);
  return totals;
}

/** Ids of `folderId` and every folder above it, so a view can reveal the path to it. */
export function folderAncestorChain(folders: Folder[], folderId: number): number[] {
  const chain: number[] = [];

  const walk = (folder: Folder, path: number[]): boolean => {
    const here = [...path, folder.id];
    if (folder.id === folderId) {
      chain.push(...here);
      return true;
    }
    return (folder.children ?? []).some((child) => walk(child, here));
  };

  folders.some((f) => walk(f, []));
  return chain;
}

/** The subtree rooted at `folderId`, or null when it isn't in this tree. */
export function findFolderNode(folders: Folder[], folderId: number): Folder | null {
  for (const folder of folders) {
    if (folder.id === folderId) return folder;
    const found = findFolderNode(folder.children ?? [], folderId);
    if (found) return found;
  }
  return null;
}
