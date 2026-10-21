import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { AutomationRepairAttemptView, AutomationRepairJob } from "@/lib/api/automation-repairs";
import { buildAttemptDiagnostics, confirmedAttemptModels, repairActivityMilestones, RepairAttemptHistory } from "./RepairAttemptHistory";

const attempt = {
  id: 31, jobId: 9, attemptNumber: 1, workerId: "repair-worker-slot1-abc", status: "triaged", phase: "finished",
  startedAt: "2026-10-21T10:00:00Z", finishedAt: "2026-10-21T10:02:30Z", sourceCommit: "a".repeat(40), sessionId: "session-123",
  diagnosis: "Investigation completed.", result: null,
  runtimeMetadata: { requestedModel: "requested-only", nodeVersion: "v24.21.0", runtimeImage: "repair-runtime", policyFingerprint: "policy-123", primarySupportsImages: true,
    executions: [{ id: "call-1", phase: "triage", batch: 0, sequence: 1, provider: "google", requestedModel: "requested-only", status: "completed", startedAt: "2026-10-21T10:00:00Z", usage: null }] },
} as AutomationRepairAttemptView;
const events = [
  { id: 1, phase: "queued", message: "Complete build investigation queued", createdAt: "2026-10-21T10:00:00Z" },
  { id: 2, phase: "preparing", message: "Repair worker claimed the job", createdAt: "2026-10-21T10:00:01Z" },
  { id: 3, phase: "triaging", message: "Reviewing build failures, group 1 of 4", createdAt: "2026-10-21T10:00:02Z" },
  { id: 4, phase: "triaging", message: "Reviewing build failures, group 2 of 4", createdAt: "2026-10-21T10:00:03Z" },
  { id: 5, phase: "triaging", message: "Provider unavailable; continued with fallback", createdAt: "2026-10-21T10:00:04Z" },
  { id: 6, phase: "finished", message: "All failures reviewed", createdAt: "2026-10-21T10:02:30Z" },
] as NonNullable<AutomationRepairJob["events"]>;
const job = { id: 9, projectId: 2, testRunId: 161, executionId: 360, executionIndex: 5, attempts: [attempt], events } as AutomationRepairJob;

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("compact repair history", () => {
  it("keeps worker IDs and duration while omitting infrastructure fields and empty placeholders", () => {
    render(<RepairAttemptHistory job={job} />);
    expect(screen.getByText("Attempt #1 · Review complete")).toBeTruthy();
    expect(screen.getByText(attempt.workerId!)).toBeTruthy();
    expect(screen.getByText(/2m 30s duration/)).toBeTruthy();
    expect(screen.queryByText("Investigation completed.")).toBeNull();
    for (const text of ["nodeVersion", "runtimeImage", "policyFingerprint", "primarySupportsImages", "Not recorded", "requested-only"])
      expect(screen.queryByText(text)).toBeNull();
  });
  it("keeps the failure reason visible for attempts needing attention", () => {
    render(<RepairAttemptHistory job={{ ...job, attempts: [{ ...attempt, status: "failed", diagnosis: "Provider request failed." }] }} />);
    expect(screen.getByText("Provider request failed.")).toBeTruthy();
  });
  it("does not treat a requested or uncertain model as confirmed", () => {
    expect(confirmedAttemptModels(attempt)).toEqual([]);
    expect(confirmedAttemptModels({ ...attempt, runtimeMetadata: { ...attempt.runtimeMetadata, resolvedModel: "actual-model" } })).toEqual(["actual-model"]);
    const uncertain = { ...attempt, result: { usage: { triage: { model: "mixed-model", modelUncertain: true } } } } as AutomationRepairAttemptView;
    expect(confirmedAttemptModels(uncertain)).toEqual([]);
  });
  it("copies correlation IDs and the complete runtime metadata", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<RepairAttemptHistory job={job} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy diagnostics for attempt #1" }));
    await screen.findByText("Diagnostics copied");
    const copied = JSON.parse(writeText.mock.calls[0][0]);
    expect(copied).toMatchObject({ repairId: 9, testRunId: 161, executionId: 360, attempt: { id: 31, workerId: attempt.workerId, sessionId: "session-123", sourceCommit: attempt.sourceCommit, runtimeMetadata: { policyFingerprint: "policy-123", nodeVersion: "v24.21.0", primarySupportsImages: true } } });
    expect(copied.activity).toHaveLength(events.length);
    expect(copied.attempt.runtimeMetadata.executions).toHaveLength(1);
  });
  it("offers selectable diagnostics when clipboard access fails", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
    render(<RepairAttemptHistory job={job} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy diagnostics for attempt #1" }));
    await screen.findByText(/Could not copy/);
    expect(screen.getByLabelText("Diagnostics for attempt #1").textContent).toContain(attempt.workerId);
  });
  it("condenses batch progress but preserves important failures and the full event list", () => {
    render(<RepairAttemptHistory job={job} />);
    const timeline = screen.getByRole("region", { name: "Activity milestones" });
    expect(within(timeline).getAllByRole("listitem")).toHaveLength(4);
    expect(within(timeline).queryByText(/group 2 of 4/)).toBeNull();
    expect(within(timeline).getByText("Provider unavailable; continued with fallback")).toBeTruthy();
    const full = screen.getByText("All activity").closest("details")!;
    expect(full.open).toBe(false);
    expect(within(full).getByText(/group 2 of 4/)).toBeTruthy();
  });
  it("recognizes preparation messages even when a legacy worker reports the triaging phase", () => {
    const saved = [
      { ...events[2], message: "Preparing automation changes for group 1" },
      events[4],
      { ...events[4], id: 7, createdAt: "2026-10-21T10:00:05Z", message: "Preparing automation changes for group 2" },
    ];
    expect(repairActivityMilestones(saved).map((milestone) => milestone.label)).toEqual([
      "Preparing changes", "Provider unavailable; continued with fallback",
    ]);
  });
  it("omits absent worker/model/timestamp fields", () => {
    render(<RepairAttemptHistory job={{ ...job, events: [], attempts: [{ ...attempt, workerId: null, startedAt: null, finishedAt: null, runtimeMetadata: null, diagnosis: null }] }} />);
    expect(screen.queryByText(/Worker ID:/)).toBeNull();
    expect(screen.queryByText(/Confirmed model/)).toBeNull();
    expect(screen.queryByText(/Invalid Date|Not recorded|duration/)).toBeNull();
  });
  it("redacts credential-shaped strings without losing the worker ID", () => {
    const saved = { ...attempt, diagnosis: "password=private" };
    const copied = JSON.parse(buildAttemptDiagnostics(job, saved));
    expect(copied.attempt.workerId).toBe(attempt.workerId);
    expect(copied.attempt.diagnosis).not.toContain("private");
  });
});
