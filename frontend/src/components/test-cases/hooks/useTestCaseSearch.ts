import { useEffect, useRef, useState } from 'react';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCase } from '@/types';

export const SEARCH_DEBOUNCE_MS = 300;
export const SEARCH_RESULT_LIMIT = 100;

export interface UseTestCaseSearchResult {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchResults: TestCase[] | null;
  searchLoading: boolean;
  searchTruncated: boolean;
}

export function useTestCaseSearch(projectId: number): UseTestCaseSearchResult {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<TestCase[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      requestIdRef.current += 1;
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    setSearchLoading(true);

    const timer = setTimeout(() => {
      testCasesApi
        .search({ projectId, q: trimmed, limit: SEARCH_RESULT_LIMIT })
        .then((res) => {
          if (requestIdRef.current !== requestId) return;
          setSearchResults(res.data);
          setSearchLoading(false);
        })
        .catch(() => {
          if (requestIdRef.current !== requestId) return;
          setSearchResults([]);
          setSearchLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchQuery, projectId]);

  return {
    searchQuery,
    setSearchQuery,
    searchResults,
    searchLoading,
    searchTruncated: (searchResults?.length ?? 0) === SEARCH_RESULT_LIMIT,
  };
}
