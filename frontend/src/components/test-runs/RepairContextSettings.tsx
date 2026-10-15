'use client';
import { useEffect, useState } from 'react';
import type { TestRun } from '@/types';
import { automationRepairsApi } from '@/lib/api/automation-repairs';
import {
  productKnowledgeApi,
  type KnowledgeDocument,
} from '@/lib/api/product-knowledge';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Field, FieldLabel, FieldDescription } from '@/components/ui/Field';

export function RepairContextSettings({ run }: { run: TestRun }) {
  const [label, setLabel] = useState(run.repairContext?.label ?? '');
  const [applicability, setApplicability] = useState(
    run.repairContext?.applicability ?? '',
  );
  const [ids, setIds] = useState<number[]>(
    run.repairContext?.sources.flatMap((s) =>
      s.documentId ? [s.documentId] : [],
    ) ?? [],
  );
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [messages, setMessages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      automationRepairsApi.context(run.id),
      productKnowledgeApi.list(run.projectId),
    ])
      .then(([context, documents]) => {
        if (cancelled) return;
        setMessages(context.data.limitations);
        setDocs(documents.data);
        if (context.data.context) {
          setLabel(context.data.context.label);
          setApplicability(context.data.context.applicability);
          setIds(
            context.data.context.sources.flatMap((s) =>
              s.documentId ? [s.documentId] : [],
            ),
          );
        }
      })
      .catch(() => {
        if (!cancelled)
          setError(
            'Could not load repair context or Product Knowledge. Check your project permissions.',
          );
      });
    return () => {
      cancelled = true;
    };
  }, [run.id, run.projectId]);
  async function save() {
    setBusy(true);
    setError('');
    try {
      await automationRepairsApi.saveContext(run.id, {
        label,
        applicability,
        documentIds: ids,
      });
      setMessages([
        'Repair context saved. Selected document content is pinned to this revision.',
      ]);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not save repair context',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Repair context"
      className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-5"
    >
      <h2 className="text-base font-semibold">Repair context</h2>
      <p className="text-sm text-[var(--muted-foreground)]">
        Identify the product and select expectation references for this run.
        Logs and screenshots describe observations; they do not define correct
        behavior.
      </p>
      <Field>
        <FieldLabel htmlFor="repair-context-label">
          Product or context
        </FieldLabel>
        <Input
          id="repair-context-label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={200}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="repair-context-applicability">
          Applicability
        </FieldLabel>
        <Input
          id="repair-context-applicability"
          value={applicability}
          onChange={(e) => setApplicability(e.target.value)}
          maxLength={4000}
        />
        <FieldDescription>
          Describe the feature, environment or product version these references
          apply to.
        </FieldDescription>
      </Field>
      <fieldset disabled={busy}>
        <legend className="mb-2 text-sm font-medium">
          Expectation documents · select up to 5
        </legend>
        {docs.length === 0 && (
          <p className="text-xs text-[var(--muted-foreground)]">
            No accessible documents. Execution case expectations and explicit QA
            clarifications can still support an investigation.
          </p>
        )}
        {docs.map((doc) => (
          <label key={doc.id} className="mb-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-[var(--primary)]"
              checked={ids.includes(doc.id)}
              disabled={
                !doc.indexedAt || (!ids.includes(doc.id) && ids.length >= 5)
              }
              onChange={(e) =>
                setIds(
                  e.target.checked
                    ? [...ids, doc.id]
                    : ids.filter((id) => id !== doc.id),
                )
              }
            />
            {doc.name}
            {!doc.indexedAt && ' · not indexed'}
          </label>
        ))}
      </fieldset>
      {!!ids.length && (
        <Button variant="outline" disabled={busy} onClick={() => setIds([])}>
          Clear selected documents
        </Button>
      )}
      <p className="text-xs text-[var(--muted-foreground)]">
        Saving confirms these references are applicable expectations for this
        run. Save again to refresh changed documents. Historical job sources
        remain unchanged.
      </p>
      {messages.map((message) => (
        <p
          key={message}
          role="status"
          className="text-sm text-[var(--muted-foreground)]"
        >
          {message}
        </p>
      ))}
      {error && (
        <p
          role="alert"
          className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]"
        >
          {error}
        </p>
      )}
      <Button disabled={busy} onClick={save}>
        Save repair context
      </Button>
    </section>
  );
}
