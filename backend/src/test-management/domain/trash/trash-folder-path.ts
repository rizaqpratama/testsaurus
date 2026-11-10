export interface StoredFolderPath {
  suiteId: number;
  names: string[];
}

export function parseFolderPath(raw: string | null): StoredFolderPath | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredFolderPath;
    return Array.isArray(parsed?.names) && typeof parsed.suiteId === 'number' ? parsed : null;
  } catch {
    return null;
  }
}
