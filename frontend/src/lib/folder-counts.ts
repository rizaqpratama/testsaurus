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

/** `folderId` plus every descendant folder id in a flat folder list. */
export function collectDescendantFolderIds(folders: Folder[], rootId: number): Set<number> {
  const childrenByParent = new Map<number, number[]>();
  for (const folder of folders) {
    if (folder.parentId == null) continue;
    const siblings = childrenByParent.get(folder.parentId) ?? [];
    siblings.push(folder.id);
    childrenByParent.set(folder.parentId, siblings);
  }

  const result = new Set<number>([rootId]);
  const walk = (id: number) => {
    for (const childId of childrenByParent.get(id) ?? []) {
      result.add(childId);
      walk(childId);
    }
  };
  walk(rootId);
  return result;
}

/** folderId -> that folder plus every descendant folder id. */
export function buildDescendantFolderIdMap(folders: Folder[]): Map<number, Set<number>> {
  const map = new Map<number, Set<number>>();
  for (const folder of folders) {
    map.set(folder.id, collectDescendantFolderIds(folders, folder.id));
  }
  return map;
}

/** folderId -> breadcrumb label such as `Api / Auto Resize / Auto Resize VN`. */
export function buildFolderPathLabels(folders: Folder[]): Map<number, string> {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const labels = new Map<number, string>();

  const pathFor = (id: number): string => {
    const cached = labels.get(id);
    if (cached) return cached;

    const folder = byId.get(id);
    if (!folder) return '';

    const label =
      folder.parentId != null && byId.has(folder.parentId)
        ? `${pathFor(folder.parentId)} / ${folder.name}`
        : folder.name;
    labels.set(id, label);
    return label;
  };

  for (const folder of folders) pathFor(folder.id);
  return labels;
}
