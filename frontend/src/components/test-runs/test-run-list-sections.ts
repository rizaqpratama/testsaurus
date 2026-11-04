export function measuredSectionEmpty(filtered: boolean) {
  if (filtered) {
    return {
      title: 'No measured test runs match these filters',
      description: 'Measured runs that match the current search, status, or mode appear here.',
    };
  }
  return {
    title: 'No measured test runs',
    description: 'Star an automated run to keep it in this section.',
  };
}

export function otherSectionEmpty(filtered: boolean, measuredCount: number) {
  if (filtered && measuredCount === 0) {
    return {
      title: 'No test runs match these filters',
      description: 'Try a different search, status, or mode.',
    };
  }
  if (filtered) {
    return {
      title: 'No other test runs match these filters',
      description: 'Matching measured runs stay in the section above.',
    };
  }
  if (measuredCount > 0) {
    return {
      title: 'No other test runs',
      description: 'Every matching run is in Measured test runs.',
    };
  }
  return {
    title: 'No test runs yet',
    description: 'Create your first test run to start executing tests.',
  };
}

/** When Other is asked for a page that no longer exists, return the last page. */
export function clampedOtherPage(requested: number, pages: number, total: number): number | null {
  if (total > 0 && pages > 0 && requested > pages) return pages;
  return null;
}
