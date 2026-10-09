import type { Folder, TestCase } from '@/types';
import type { CompiledScenario } from '@/lib/gherkin';

export const TREE_COLLAPSE_THRESHOLD = 100;
export const TREE_ROW_HEIGHT = 40;

export type TestCaseTreeRow =
  | {
    type: 'folder';
    key: string;
    folderId: number;
    folderName: string;
    depth: number;
    caseIds: number[];
  }
  | {
    type: 'case';
    key: string;
    testCase: TestCase;
    depth: number;
    outlineRowCount: number;
    outlineExpanded: boolean;
  }
  | {
    type: 'outline';
    key: string;
    testCase: TestCase;
    outlineRow: CompiledScenario;
    depth: number;
  };

export function buildFolderTree(folders: Folder[]): Array<Folder & { children: Folder[] }> {
  const map = new Map<number, Folder & { children: Folder[] }>();
  folders.forEach((folder) => map.set(folder.id, { ...folder, children: [] }));
  const roots: Array<Folder & { children: Folder[] }> = [];
  map.forEach((folder) => {
    if (folder.parentId && map.has(folder.parentId)) {
      map.get(folder.parentId)!.children.push(folder);
    } else {
      roots.push(folder);
    }
  });
  return roots;
}

export function folderBranchHasVisibleCases(
  folder: Folder & { children?: Folder[] },
  folderIdsWithCases: Set<number>,
): boolean {
  if (folderIdsWithCases.has(folder.id)) return true;
  return (folder.children ?? []).some((child) =>
    folderBranchHasVisibleCases(child as Folder & { children?: Folder[] }, folderIdsWithCases),
  );
}

export function collectExpandableFolderIds(
  tree: Array<Folder & { children?: Folder[] }>,
  folderIdsWithCases: Set<number>,
): number[] {
  const ids: number[] = [];
  const visit = (folder: Folder & { children?: Folder[] }) => {
    if (!folderBranchHasVisibleCases(folder, folderIdsWithCases)) return;
    ids.push(folder.id);
    (folder.children ?? []).forEach((child) => visit(child as Folder & { children?: Folder[] }));
  };
  tree.forEach((folder) => visit(folder));
  return ids;
}

interface FlattenTreeRowsInput {
  tree: Array<Folder & { children?: Folder[] }>;
  testCases: TestCase[];
  folderIdsWithCases: Set<number>;
  expandedFolders: Set<number>;
  expandedOutlineCases: Set<number>;
  outlineRowsById: Map<number, CompiledScenario[]>;
  descendantFolderIds: Map<number, Set<number>>;
}

export function flattenTestCaseTreeRows({
  tree,
  testCases,
  folderIdsWithCases,
  expandedFolders,
  expandedOutlineCases,
  outlineRowsById,
  descendantFolderIds,
}: FlattenTreeRowsInput): TestCaseTreeRow[] {
  const rows: TestCaseTreeRow[] = [];

  const visitFolder = (folder: Folder & { children?: Folder[] }, depth: number) => {
    if (!folderBranchHasVisibleCases(folder, folderIdsWithCases)) return;

    const subtreeFolderIds = descendantFolderIds.get(folder.id) ?? new Set([folder.id]);
    const subtreeTestCases = testCases.filter(
      (testCase) => testCase.folderId != null && subtreeFolderIds.has(testCase.folderId),
    );
    const caseIds = subtreeTestCases.map((testCase) => testCase.id);

    rows.push({
      type: 'folder',
      key: `folder:${folder.id}`,
      folderId: folder.id,
      folderName: folder.name,
      depth,
      caseIds,
    });

    if (!expandedFolders.has(folder.id)) return;

    testCases
      .filter((testCase) => testCase.folderId === folder.id)
      .forEach((testCase) => {
        const outlineRows = outlineRowsById.get(testCase.id) ?? [];
        const outlineExpanded = expandedOutlineCases.has(testCase.id);
        rows.push({
          type: 'case',
          key: `case:${testCase.id}`,
          testCase,
          depth,
          outlineRowCount: outlineRows.length,
          outlineExpanded,
        });

        if (outlineRows.length > 0 && outlineExpanded) {
          outlineRows.forEach((outlineRow) => {
            rows.push({
              type: 'outline',
              key: `outline:${testCase.id}:${outlineRow.outlineIdx}`,
              testCase,
              outlineRow,
              depth,
            });
          });
        }
      });

    (folder.children ?? []).forEach((child) => {
      visitFolder(child as Folder & { children?: Folder[] }, depth + 1);
    });
  };

  tree.forEach((folder) => visitFolder(folder, 0));
  return rows;
}
