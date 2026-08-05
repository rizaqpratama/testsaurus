'use client';

import { useEffect, useState } from 'react';
import { foldersApi } from '@/lib/api/folders';
import { useAppStore } from '@/store';
import type { Folder } from '@/types';

export interface FolderPathSegment {
  id: number;
  name: string;
}

export interface UseFolderPathResult {
  /** Root → target inclusive. Empty while loading, or when the folder isn't found. */
  path: FolderPathSegment[];
  loading: boolean;
}

/**
 * The tree is fetched per project rather than per suite: the unfiltered
 * endpoint returns every folder in the project, so the walk resolves even when
 * the sidebar's selected suite differs from the folder being viewed.
 *
 * The in-flight promise is cached (not just its result) so the folder page and
 * the test case page share a single request as the user navigates between them.
 * `version` is the store's `foldersVersion` — any create/rename/move/delete
 * bumps it and the next mount refetches.
 */
const treeCache = new Map<number, { version: number; promise: Promise<Folder[]> }>();

function loadTree(projectId: number, version: number): Promise<Folder[]> {
  const cached = treeCache.get(projectId);
  if (cached && cached.version === version) return cached.promise;

  const promise = foldersApi.getTree(projectId).then((res) => res.data);
  // A failed fetch must not be cached, or the breadcrumb stays broken for the
  // rest of the session.
  promise.catch(() => {
    if (treeCache.get(projectId)?.promise === promise) treeCache.delete(projectId);
  });
  treeCache.set(projectId, { version, promise });
  return promise;
}

/** Exported for tests — the cache is module state and would leak between them. */
export function clearFolderPathCache() {
  treeCache.clear();
}

export function findFolderPath(folders: Folder[], folderId: number): FolderPathSegment[] {
  for (const folder of folders) {
    if (folder.id === folderId) return [{ id: folder.id, name: folder.name }];
    const childPath = findFolderPath(folder.children ?? [], folderId);
    if (childPath.length > 0) return [{ id: folder.id, name: folder.name }, ...childPath];
  }
  return [];
}

export function useFolderPath(projectId: number, folderId: number | null): UseFolderPathResult {
  const foldersVersion = useAppStore((s) => s.foldersVersion);
  const [path, setPath] = useState<FolderPathSegment[]>([]);
  const [loading, setLoading] = useState(folderId !== null);

  useEffect(() => {
    if (folderId === null || Number.isNaN(folderId)) {
      setPath([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    loadTree(projectId, foldersVersion)
      .then((folders) => {
        if (!active) return;
        setPath(findFolderPath(folders, folderId));
      })
      .catch(() => {
        if (active) setPath([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, folderId, foldersVersion]);

  return { path, loading };
}
