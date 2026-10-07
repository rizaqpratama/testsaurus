import type { TestCase } from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';

export function compareTestCases(sort: TestCaseSort) {
  return (a: TestCase, b: TestCase) => {
    if (sort.sortBy === 'sequence') {
      const result = String(a.refId ?? '').localeCompare(String(b.refId ?? ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      return sort.sortDir === 'asc' ? result : -result;
    }
    const left = String(a[sort.sortBy === 'coverage' ? 'automationTestCoverage' : sort.sortBy] ?? '');
    const right = String(b[sort.sortBy === 'coverage' ? 'automationTestCoverage' : sort.sortBy] ?? '');
    const result = left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
    return sort.sortDir === 'asc' ? result : -result;
  };
}

export function sortTestCases(testCases: TestCase[], sort: TestCaseSort): TestCase[] {
  return [...testCases].sort(compareTestCases(sort));
}
