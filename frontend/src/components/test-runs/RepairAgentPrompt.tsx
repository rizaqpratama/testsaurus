"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy } from "lucide-react";
import Button from "@/components/ui/Button";
import type { AutomationRepairJob } from "@/lib/api/automation-repairs";
import { buildRepairAgentPrompt } from "@/lib/repair-handoff";
import { RepairDisclosure } from "./RepairDisclosure";

export function RepairAgentPrompt({ job, label = "Copy agent prompt" }: { job: AutomationRepairJob; label?: string }) {
  const [feedback, setFeedback] = useState("");
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const preview = useMemo(
    () => (origin ? buildRepairAgentPrompt(job, origin) : ""),
    [job, origin],
  );
  useEffect(() => setFeedback(""), [preview]);
  async function copy() {
    const text = buildRepairAgentPrompt(job, window.location.origin);
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Copied");
    } catch {
      setFeedback("Could not copy. Open Preview prompt and select the text.");
    }
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" onClick={() => void copy()}>
          <Copy data-icon="inline-start" aria-hidden="true" />
          {label}
        </Button>
        <span className="text-xs text-[var(--muted-foreground)]">
          {job.pullRequestUrl ? "Validate locally" : "Investigate locally"}
        </span>
        <span role="status" className="text-xs text-[var(--muted-foreground)]">
          {feedback}
        </span>
      </div>
      <div>
        <RepairDisclosure title="Preview prompt">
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
  );
}
