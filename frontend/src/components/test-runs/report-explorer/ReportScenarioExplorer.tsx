'use client';

import type { AllureOutcome, ReportScenarioPage, ReportScenarioSummary } from '@/types';
import { formatDuration, OUTCOME_LABELS, OutcomeBadge, REPORT_OUTCOMES } from './ReportPrimitives';

export default function ReportScenarioExplorer({
  result,
  query,
  selectedOutcomes,
  selectedTags,
  selectedSuite,
  selectedScenarioId,
  sort,
  suites,
  tags,
  onQueryChange,
  onToggleOutcome,
  onToggleTag,
  onSuiteChange,
  onSortChange,
  onSelectScenario,
  onClearFilters,
  onPageChange,
}: {
  result: ReportScenarioPage | null;
  query: string;
  selectedOutcomes: AllureOutcome[];
  selectedTags: string[];
  selectedSuite: string;
  selectedScenarioId: string | null;
  sort: 'name' | 'outcome' | 'duration';
  suites: string[];
  tags: string[];
  onQueryChange: (value: string) => void;
  onToggleOutcome: (outcome: AllureOutcome) => void;
  onToggleTag: (tag: string) => void;
  onSuiteChange: (suite: string) => void;
  onSortChange: (sort: 'name' | 'outcome' | 'duration') => void;
  onSelectScenario: (scenario: ReportScenarioSummary) => void;
  onClearFilters: () => void;
  onPageChange: (page: number) => void;
}) {
  const hasFilters = Boolean(query || selectedOutcomes.length || selectedTags.length || selectedSuite);

  return (
    <section aria-label="Report scenario explorer" className="min-w-0 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <div className="space-y-4 border-b border-[var(--hairline)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink)]">Scenarios</h2>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              {result ? `${result.filtered.toLocaleString()} shown · ${result.total.toLocaleString()} total` : 'Loading report scenarios…'}
            </p>
          </div>
          {hasFilters && <button type="button" onClick={onClearFilters} className="text-xs font-medium text-[var(--accent)] hover:underline">Clear filters</button>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0 sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-[var(--body)]">Search scenarios</span>
            <input
              type="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Name, test reference, or safe report text"
              className="h-10 w-full rounded-[var(--rounded-md)] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted-soft)] focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/15"
              aria-label="Search scenarios"
            />
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-[var(--body)]">Suite / feature</span>
            <select
              value={selectedSuite}
              onChange={(event) => onSuiteChange(event.target.value)}
              aria-label="Filter by suite or feature"
              className="h-10 w-full rounded-[var(--rounded-md)] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--ring)]"
            >
              <option value="">All suites / features</option>
              {suites.map((suite) => <option key={suite} value={suite}>{suite}</option>)}
            </select>
            <span className="mt-1 block text-xs text-[var(--muted-foreground)]">Feature labels are used when a report has no suite.</span>
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-[var(--body)]">Sort by</span>
            <select
              value={sort}
              onChange={(event) => onSortChange(event.target.value as 'name' | 'outcome' | 'duration')}
              aria-label="Sort scenarios"
              className="h-10 w-full rounded-[var(--rounded-md)] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-sm text-[var(--ink)] outline-none focus:border-[var(--ring)]"
            >
              <option value="name">Name</option>
              <option value="outcome">Outcome</option>
              <option value="duration">Duration</option>
            </select>
          </label>
        </div>

        <fieldset>
          <legend className="mb-2 text-xs font-medium text-[var(--body)]">Outcome</legend>
          <div className="flex flex-wrap gap-2">
            {REPORT_OUTCOMES.map((outcome) => {
              const checked = selectedOutcomes.includes(outcome);
              return (
                <label key={outcome} className={`inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-[var(--rounded-pill)] border px-3 py-1 text-xs ${checked ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]' : 'border-[var(--hairline-strong)] text-[var(--body)] hover:bg-[var(--canvas-soft)]'}`}>
                  <input type="checkbox" checked={checked} onChange={() => onToggleOutcome(outcome)} className="size-3.5 accent-[var(--primary)]" />
                  {OUTCOME_LABELS[outcome]}
                </label>
              );
            })}
          </div>
        </fieldset>

        {tags.length > 0 && (
          <details className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3">
            <summary className="cursor-pointer text-xs font-medium text-[var(--body)]">
              Tags{selectedTags.length > 0 ? ` · ${selectedTags.length} selected` : ''}
            </summary>
            <div className="mt-3 flex max-h-44 flex-wrap gap-2 overflow-auto">
              {tags.map((tag) => (
                <label key={tag} className="inline-flex items-center gap-2 rounded-[var(--rounded-pill)] border border-[var(--hairline)] px-2.5 py-1.5 text-xs text-[var(--body)]">
                  <input type="checkbox" checked={selectedTags.includes(tag)} onChange={() => onToggleTag(tag)} className="size-3.5 accent-[var(--primary)]" />
                  <span className="max-w-48 truncate">{tag}</span>
                </label>
              ))}
            </div>
          </details>
        )}
      </div>

      {!result ? (
        <div className="p-6 text-sm text-[var(--muted-foreground)]" role="status">Loading scenarios…</div>
      ) : result.items.length === 0 ? (
        <div className="p-8 text-center">
          <h3 className="text-sm font-semibold text-[var(--ink)]">{result.total === 0 ? 'No scenarios in this generation' : result.filtered === 0 ? 'No scenarios match these filters' : 'No scenarios on this page'}</h3>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">{result.total === 0 ? 'This report generation contains no scenario results.' : hasFilters ? 'Clear or adjust the filters to see more of this report.' : 'There are no scenarios on this page.'}</p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-[var(--hairline-soft)]">
            {result.items.map((scenario) => {
              const selected = scenario.id === selectedScenarioId;
              return (
                <li key={scenario.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelectScenario(scenario)}
                    className={`block w-full px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] ${selected ? 'bg-[var(--canvas-soft)]' : 'hover:bg-[var(--canvas-soft)]'}`}
                  >
                    <div className="flex items-start gap-3">
                      <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${scenario.status === 'passed' ? 'bg-[var(--semantic-success)]' : scenario.status === 'failed' || scenario.status === 'broken' ? 'bg-[var(--semantic-error)]' : 'bg-[var(--semantic-warning)]'}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 break-words text-sm font-medium text-[var(--ink)]">{scenario.name}</span>
                          <OutcomeBadge outcome={scenario.status} />
                        </div>
                        <p className="mt-1 truncate text-xs text-[var(--muted-foreground)]">
                          {scenario.suite.length ? scenario.suite.join(' › ') : 'Unclassified suite / feature'}
                          {scenario.tcRefId ? ` · ${scenario.tcRefId}` : ''}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)]">
                          <span>{formatDuration(scenario.durationMs)}</span>
                          <span>{scenario.attemptCount} attempt{scenario.attemptCount === 1 ? '' : 's'}</span>
                          {scenario.flaky && <span className="rounded-[var(--rounded-pill)] bg-[var(--semantic-warning)]/15 px-2 py-0.5 text-[var(--ink)]">Flaky</span>}
                          {scenario.muted && <span className="rounded-[var(--rounded-pill)] bg-[var(--surface-strong)] px-2 py-0.5">Muted</span>}
                          {scenario.mapping === 'ambiguous' && <span>Ambiguous mapping</span>}
                          {scenario.mapping === 'unmatched' && <span>Unmatched</span>}
                          {scenario.tags.slice(0, 4).map((tag) => <span key={tag} className="rounded-[var(--rounded-pill)] border border-[var(--hairline)] px-2 py-0.5">{tag}</span>)}
                          {scenario.tags.length > 4 && <span>+{scenario.tags.length - 4} tags</span>}
                        </div>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          <nav aria-label="Scenario pages" className="flex items-center justify-between border-t border-[var(--hairline)] px-4 py-3">
            <span className="text-xs text-[var(--muted-foreground)]">Page {result.page} of {Math.max(result.pages, 1)}</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => onPageChange(result.page - 1)} disabled={result.page <= 1} className="min-h-9 rounded-[var(--rounded-md)] border border-[var(--hairline-strong)] px-3 text-xs font-medium text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50">Previous</button>
              <button type="button" onClick={() => onPageChange(result.page + 1)} disabled={result.page >= result.pages} className="min-h-9 rounded-[var(--rounded-md)] border border-[var(--hairline-strong)] px-3 text-xs font-medium text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50">Next</button>
            </div>
          </nav>
        </>
      )}
    </section>
  );
}
