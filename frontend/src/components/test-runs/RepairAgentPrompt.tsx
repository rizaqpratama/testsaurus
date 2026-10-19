"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy } from "lucide-react";
import Button from "@/components/ui/Button";
import type { AutomationRepairJob } from "@/lib/api/automation-repairs";
import { buildRepairAgentPrompt, repairHandoffMode } from "@/lib/repair-handoff";
import { RepairDisclosure } from "./RepairDisclosure";

export function RepairAgentPrompt({ job }: { job: AutomationRepairJob }) {
  const mode = repairHandoffMode(job);
  const [feedback, setFeedback] = useState("");
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const preview = useMemo(
    () => (origin && mode ? buildRepairAgentPrompt(job, origin) : ""),
    [job, origin, mode],
  );
  useEffect(() => setFeedback(""), [preview]);
  async function copy() {
    const text = buildRepairAgentPrompt(job, window.location.origin);
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Copied");
    } catch {
      setFeedback("Could not copy. Open Preview updated prompt and select the text.");
    }
  }
  if (!mode) return null;
  return (
    <RepairDisclosure title={mode === 'validate' ? 'Validate locally' : 'Continue investigation locally'}>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-xs text-[var(--muted-foreground)]">
          {mode === 'validate' ? 'Copy the current PR and recorded case context for local validation.' : 'Copy the latest displayed findings and blockers to continue unresolved cases with your local agent.'}
          {' '}Copied text is a snapshot; local work does not sync back to this report.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={() => void copy()}>
            <Copy data-icon="inline-start" aria-hidden="true" />
            Copy updated prompt
          </Button>
          <span role="status" className="text-xs text-[var(--muted-foreground)]">
            {feedback}
          </span>
        </div>
        <div>
          <RepairDisclosure title="Preview updated prompt">
            <pre
              tabIndex={0}
              aria-label="Local agent prompt"
              className="max-h-80 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed"
            >
              {preview}
            </pre>
          </RepairDisclosure>
        </div>
      </div>
    </RepairDisclosure>
  );
}
