'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { JiraQualityResult, JiraReadiness } from '@testsaurus/shared';
import { cn } from '@/lib/cn';
import Spinner from '@/components/ui/Spinner';

const READINESS_STYLES: Record<JiraReadiness, { badge: string; label: string; border: string }> = {
  READY_FOR_TEST_GENERATION: {
    badge: 'bg-green-500/20 text-green-600 border-green-500/30',
    label: 'READY',
    border: 'border-green-500/30',
  },
  PARTIAL_GENERATION_ONLY: {
    badge: 'bg-yellow-500/20 text-yellow-600 border-yellow-500/30',
    label: 'PARTIAL',
    border: 'border-yellow-500/30',
  },
  NOT_READY: {
    badge: 'bg-red-500/20 text-red-600 border-red-500/30',
    label: 'NOT READY',
    border: 'border-red-500/30',
  },
};

const GENERATABLE_FLAGS = [
  { key: 'happyPath', label: 'Happy Path' },
  { key: 'negativeCases', label: 'Negative Cases' },
  { key: 'permissionCases', label: 'Permission Cases' },
  { key: 'edgeCases', label: 'Edge Cases' },
  { key: 'apiCases', label: 'API Cases' },
  { key: 'uiCases', label: 'UI Cases' },
  { key: 'integrationCases', label: 'Integration Cases' },
  { key: 'regressionCases', label: 'Regression Cases' },
] as const;

const DIMENSION_LABELS: Record<string, string> = {
  requirementClarity: 'Requirement Clarity',
  acceptanceCriteriaTestability: 'AC Testability',
  actorRoleClarity: 'Actor / Role Clarity',
  scopeBoundary: 'Scope Boundary',
  dataFieldRules: 'Data / Field Rules',
  positiveBehavior: 'Positive Behavior',
  negativeBehavior: 'Negative Behavior',
  workflowStateRules: 'Workflow / State Rules',
  uiApiContract: 'UI / API Contract',
  dependenciesConfig: 'Dependencies / Config',
  testDataReadiness: 'Test Data Readiness',
  sideEffectsObservability: 'Side Effects / Observability',
};

const DIMENSION_MAX: Record<string, number> = {
  requirementClarity: 3,
  acceptanceCriteriaTestability: 4,
  actorRoleClarity: 2,
  scopeBoundary: 3,
  dataFieldRules: 3,
  positiveBehavior: 2,
  negativeBehavior: 3,
  workflowStateRules: 3,
  uiApiContract: 3,
  dependenciesConfig: 2,
  testDataReadiness: 2,
  sideEffectsObservability: 1,
};

const TOTAL_MAX = 31;

interface JiraQualityPanelProps {
  result: JiraQualityResult;
  onDismiss: () => void;
  onGenerateFull: (ticketId: string) => void;
  onGeneratePartial: (ticketId: string, mode: string) => void;
  onStartClarification: (questions: string[]) => void;
}

export default function JiraQualityPanel({
  result,
  onDismiss,
  onGenerateFull,
  onGeneratePartial,
  onStartClarification,
}: JiraQualityPanelProps) {
  const [expandedScores, setExpandedScores] = useState(false);
  const [generating, setGenerating] = useState(false);
  const style = READINESS_STYLES[result.readiness];

  const canGeneratePartial = result.readiness === 'PARTIAL_GENERATION_ONLY' && result.canGenerate.happyPath;

  async function handleGenerateFull() {
    setGenerating(true);
    try {
      await onGenerateFull(result.ticketId);
    } finally {
      setGenerating(false);
    }
  }

  async function handleGeneratePartial() {
    setGenerating(true);
    try {
      await onGeneratePartial(result.ticketId, result.generationMode);
    } finally {
      setGenerating(false);
    }
  }

  const scorePercent = Math.round((result.score.total / TOTAL_MAX) * 100);

  return (
    <div className={cn(
      'mt-2 shrink-0 rounded-xl border bg-[var(--surface-card)] p-4',
      'shadow-lg animate-in slide-in-from-top-2 duration-200',
      style.border
    )}>
      {/* Header */}
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className={cn(
              'rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
              style.badge
            )}>
              {style.label}
            </span>
            {result.ticketId && (
              <Link
                href={result.ticketUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[12px] text-[var(--accent)] underline-offset-2 hover:underline"
              >
                {result.ticketId}
              </Link>
            )}
          </div>
          <p className="text-[13px] leading-snug text-[var(--body)]">{result.summary}</p>
        </div>
        <button
          onClick={onDismiss}
          className="shrink-0 rounded-md p-1 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
          title="Dismiss"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Score bar */}
      <div className="mb-4 flex items-center gap-3">
        <div className="flex items-center gap-2">
          <span className={cn(
            'text-[22px] font-bold tabular-nums',
            scorePercent >= 80 ? 'text-green-600' : scorePercent >= 50 ? 'text-yellow-600' : 'text-red-600'
          )}>
            {result.score.total}
          </span>
          <span className="text-[13px] text-[var(--muted-foreground)]">/ {TOTAL_MAX}</span>
        </div>
        <div className="h-2.5 flex-1 rounded-full bg-[var(--surface-200)]">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-500',
              scorePercent >= 80 ? 'bg-green-500' : scorePercent >= 50 ? 'bg-yellow-500' : 'bg-red-500'
            )}
            style={{ width: `${scorePercent}%` }}
          />
        </div>
        <button
          onClick={() => setExpandedScores(!expandedScores)}
          className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] underline underline-offset-1"
        >
          {expandedScores ? 'hide' : 'details'}
        </button>
      </div>

      {/* Score breakdown */}
      {expandedScores && (
        <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-1.5">
          {Object.entries(result.score.breakdown).map(([dim, score]) => {
            const max = DIMENSION_MAX[dim] ?? 3;
            const pct = Math.round((score / max) * 100);
            return (
              <div key={dim} className="flex items-center gap-2">
                <div className="h-1.5 flex-1 rounded-full bg-[var(--surface-200)]">
                  <div
                    className={cn(
                      'h-full rounded-full',
                      pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-yellow-500' : 'bg-red-500'
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-full text-[11px] text-[var(--muted-foreground)]">
                  {DIMENSION_LABELS[dim] ?? dim}
                  <span className="ml-1 tabular-nums text-[var(--foreground)]">{score}/{max}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Can Generate flags */}
      <div className="mb-4 grid grid-cols-2 gap-1.5 md:grid-cols-4">
        {GENERATABLE_FLAGS.map(({ key, label }) => {
          const can = result.canGenerate[key as keyof typeof result.canGenerate];
          return (
            <div key={key} className={cn(
              'flex items-center gap-1 rounded-md px-2 py-1 text-[11px]',
              can ? 'bg-green-500/10 text-green-600' : 'bg-[var(--surface-200)] text-[var(--muted-foreground)] line-through'
            )}>
              <span className={cn('text-sm leading-none', can ? '●' : '○')} />
              {label}
            </div>
          );
        })}
      </div>

      {/* Missing Information */}
      {result.missingInformation.length > 0 && (
        <div className="mb-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
            Missing Information
          </p>
          <div className="flex flex-col gap-1">
            {result.missingInformation.map((m, i) => (
              <div key={i} className="flex gap-2 rounded-md bg-yellow-500/10 px-2.5 py-1.5">
                <span className="mt-0.5 shrink-0 text-[13px]">⚠</span>
                <div>
                  <span className="text-[11px] font-medium text-yellow-700 dark:text-yellow-400">{m.category}: </span>
                  <span className="text-[12px] text-[var(--body)]">{m.issue}</span>
                  {m.impact && (
                    <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">{m.impact}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ambiguous Statements */}
      {result.ambiguousStatements.length > 0 && (
        <div className="mb-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
            Ambiguous Statements
          </p>
          <div className="flex flex-col gap-1">
            {result.ambiguousStatements.map((a, i) => (
              <div key={i} className="flex gap-2 rounded-md bg-orange-500/10 px-2.5 py-1.5">
                <span className="mt-0.5 shrink-0 text-[13px]">💬</span>
                <div>
                  <p className="text-[12px] text-[var(--body)]">"{a.text}"</p>
                  <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">{a.reason}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Risk Flags */}
      {result.riskFlags.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {result.riskFlags.map((flag, i) => (
            <span key={i} className="rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] text-red-600">
              ⚑ {flag.replace(/_/g, ' ')}
            </span>
          ))}
        </div>
      )}

      {/* Clarification Questions */}
      {result.recommendedClarifyingQuestions.length > 0 && (
        <div className="mb-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
            Clarifying Questions
          </p>
          <div className="flex flex-col gap-1.5">
            {result.recommendedClarifyingQuestions.map((q, i) => (
              <div key={i} className="flex gap-2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--surface-200)] text-[11px] font-medium text-[var(--muted-foreground)]">
                  {i + 1}
                </span>
                <p className="text-[13px] text-[var(--body)]">{q}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Suggested Improved AC */}
      {result.suggestedImprovedAcceptanceCriteria.length > 0 && (
        <div className="mb-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
            Suggested Improved AC
          </p>
          <div className="flex flex-col gap-1.5">
            {result.suggestedImprovedAcceptanceCriteria.map((ac, i) => (
              <div key={i} className="rounded-md border border-[var(--border)] bg-[var(--surface-200)] px-3 py-2">
                <p className="whitespace-pre-wrap text-[12px] font-mono text-[var(--body)]">{ac}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Test Generation Guidance */}
      {result.testGenerationGuidance && (
        <div className="mb-4 rounded-md border border-[var(--accent)]/20 bg-[var(--accent)]/5 px-3 py-2">
          <p className="mb-0.5 text-[11px] font-medium text-[var(--accent)]">
            Mode: {result.testGenerationGuidance.recommendedMode}
          </p>
          <p className="text-[12px] text-[var(--muted-foreground)]">{result.testGenerationGuidance.instruction}</p>
        </div>
      )}

      {/* Sub-task summary */}
      {result.subTaskSummaries && result.subTaskSummaries.length > 0 && (
        <div className="mb-4">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
            Sub-tasks ({result.subTaskSummaries.length})
          </p>
          <div className="flex flex-col gap-1">
            {result.subTaskSummaries.map((st) => (
              <div key={st.key} className="flex items-start gap-2 rounded-md bg-[var(--surface-200)] px-2.5 py-1.5">
                <span className="mt-0.5 shrink-0 text-[13px]">
                  {st.ac ? '✅' : '❌'}
                </span>
                <div className="min-w-0">
                  <span className="text-[12px] font-medium text-[var(--muted-foreground)]">{st.key}: </span>
                  <span className="text-[12px] text-[var(--body)]">{st.summary}</span>
                  {!st.ac && (
                    <span className="ml-2 text-[11px] text-yellow-600">— no AC</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
        {result.readiness === 'READY_FOR_TEST_GENERATION' && (
          <button
            onClick={handleGenerateFull}
            disabled={generating}
            className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-green-700 disabled:opacity-60"
          >
            {generating ? <Spinner className="h-4 w-4" /> : null}
            Generate Full Test Cases
          </button>
        )}

        {result.readiness === 'PARTIAL_GENERATION_ONLY' && (
          <>
            {canGeneratePartial && (
              <button
                onClick={handleGeneratePartial}
                disabled={generating}
                className="flex items-center gap-1.5 rounded-lg bg-yellow-600 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-yellow-700 disabled:opacity-60"
              >
                {generating ? <Spinner className="h-4 w-4" /> : null}
                Generate What I Can
              </button>
            )}
            {result.recommendedClarifyingQuestions.length > 0 && (
              <button
                onClick={() => onStartClarification(result.recommendedClarifyingQuestions)}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-4 py-2 text-[13px] font-medium text-[var(--body)] transition-colors hover:bg-[var(--surface-200)]"
              >
                Answer Clarifying Questions
              </button>
            )}
          </>
        )}

        {result.readiness === 'NOT_READY' && result.recommendedClarifyingQuestions.length > 0 && (
          <button
            onClick={() => onStartClarification(result.recommendedClarifyingQuestions)}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-blue-700"
          >
            Answer Clarifying Questions
          </button>
        )}

        <button
          onClick={onDismiss}
          className="ml-auto rounded-lg px-3 py-2 text-[12px] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--surface-200)] hover:text-[var(--body)]"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
