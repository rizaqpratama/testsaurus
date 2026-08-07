'use client';

import { useEffect, useRef, useState } from 'react';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCaseTitleConflict } from '@/types';

export const DUPLICATE_TITLE_DEBOUNCE_MS = 300;

export interface UseDuplicateTitleCheckResult {
  duplicates: TestCaseTitleConflict[];
  checking: boolean;
}

export interface DuplicateTitleCheckOptions {
  /** The test case being renamed, so it never reports itself. */
  excludeId?: number;
  /** Its currently saved title; an unedited title is not worth checking. */
  savedTitle?: string;
}

/**
 * Looks up test cases in the project already using this exact title, debounced
 * as the user types. The rule is soft — the result only ever drives a warning.
 *
 * Race handling copies `useTestCaseSearch` in this directory: a monotonic
 * request id drops stale responses, since nothing in this codebase uses
 * AbortController.
 */
export function useDuplicateTitleCheck(
  projectId: number,
  title: string,
  { excludeId, savedTitle }: DuplicateTitleCheckOptions = {},
): UseDuplicateTitleCheckResult {
  const [duplicates, setDuplicates] = useState<TestCaseTitleConflict[]>([]);
  const [checking, setChecking] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const trimmed = title.trim();
    // Merely opening the edit page shouldn't fire a lookup, nor nag about a
    // name the test case already carries — only an actual rename is checked.
    const unchanged =
      savedTitle !== undefined && trimmed.toLowerCase() === savedTitle.trim().toLowerCase();

    if (!trimmed || unchanged) {
      requestIdRef.current += 1; // invalidates any in-flight request
      setDuplicates([]);
      setChecking(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    setChecking(true);

    const timer = setTimeout(() => {
      testCasesApi
        .findTitleConflicts(projectId, trimmed, excludeId)
        .then((res) => {
          if (requestIdRef.current !== requestId) return;
          setDuplicates(res.data);
          setChecking(false);
        })
        .catch(() => {
          if (requestIdRef.current !== requestId) return;
          // A failed check must never stand between the user and their save.
          setDuplicates([]);
          setChecking(false);
        });
    }, DUPLICATE_TITLE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [projectId, title, excludeId, savedTitle]);

  return { duplicates, checking };
}
