import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { Folder } from '../folder.entity';
import { TestCase } from '../test-case.entity';
import { StoredFolderPath } from './trash-folder-path';

/** Resolves what a delete selection (cases and/or whole folders) covers. */
@Injectable()
export class TrashSelection {
  /**
   * Cases a selection of cases and folders covers: the folders' whole subtrees
   * plus the explicit ids, de-duplicated.
   */
  async expand(em: EntityManager, projectId: number, ids: number[], folderIds: number[]) {
    const roots = [...new Set(folderIds)];
    let subtreeFolderIds: number[] = [];
    if (roots.length) {
      const rows: { id: number }[] = await em.query(
        `WITH RECURSIVE sub AS (
           SELECT id FROM folders WHERE id = ANY($1::int[]) AND "projectId" = $2
           UNION
           SELECT f.id FROM folders f JOIN sub ON f."parentId" = sub.id WHERE f."projectId" = $2
         ) SELECT id FROM sub`,
        [roots, projectId],
      );
      subtreeFolderIds = rows.map((row) => row.id);
      const found = new Set(subtreeFolderIds);
      const missing = roots.filter((id) => !found.has(id));
      if (missing.length) throw new NotFoundException(`Folders not found: ${missing.join(', ')}`);
    }
    const inFolders = subtreeFolderIds.length
      ? await em.find(TestCase, { where: { projectId, folderId: In(subtreeFolderIds) }, select: ['id'] })
      : [];
    const caseIds = [...new Set([...ids, ...inFolders.map((testCase) => testCase.id)])];
    return { caseIds, subtreeFolderIds };
  }

  async loadLiveCases(em: EntityManager, projectId: number, ids: number[]): Promise<TestCase[]> {
    if (!ids.length) return [];
    const cases = await em.find(TestCase, { where: { id: In(ids), projectId } });
    const found = new Set(cases.map((c) => c.id));
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length) throw new NotFoundException(`Test cases not found: ${missing.join(', ')}`);
    return cases;
  }

  /** Breadcrumb for each given folder, from one read of the project's folders. */
  async captureFolderPaths(
    em: EntityManager,
    projectId: number,
    folderIds: (number | null)[],
  ): Promise<Map<number, StoredFolderPath>> {
    const wanted = [...new Set(folderIds.filter((id): id is number => id != null))];
    const result = new Map<number, StoredFolderPath>();
    if (!wanted.length) return result;
    const folders = await em.find(Folder, { where: { projectId }, select: ['id', 'name', 'parentId', 'testSuiteId'] });
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    for (const folderId of wanted) {
      const names: string[] = [];
      let suiteId: number | null = null;
      let cursor: number | null = folderId;
      for (let depth = 0; cursor != null && depth < 64; depth++) {
        const folder = byId.get(cursor);
        if (!folder) break;
        names.unshift(folder.name);
        suiteId ??= folder.testSuiteId;
        cursor = folder.parentId ?? null;
      }
      if (suiteId != null) result.set(folderId, { suiteId, names });
    }
    return result;
  }
}
