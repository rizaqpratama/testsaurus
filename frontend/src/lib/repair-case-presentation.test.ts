import { describe, it, expect } from "vitest";
import type { AutomationRepairJob } from "@/lib/api/automation-repairs";
import { initialRepairCase, repairCaseFinding, repairCaseNextAction, repairCaseOutcome, repairCaseResultPath, repairCaseSources, type RepairCase } from "./repair-case-presentation";

const job = { id: 9, projectId: 2, testRunId: 161, status: "triaged", progress: { complete: true }, repositoryOwner: "team", repositoryName: "tests", sourceCommit: "a".repeat(40) } as AutomationRepairJob;
const item = { itemId: 1, refId: "TC-1", title: "Scenario", artifacts: [], finding: { action: "repair", summary: "Original failure finding", reasoning: "Detailed reasoning", evidence: [], limitations: [], sourceReferences: [{ path: "tests/example.py", line: 12 }] } } as unknown as RepairCase;

describe("repair case presentation", () => {
  it("keeps a prepared change separate from the original diagnosis", () => {
    const prepared = { ...item, preparation: { status: "prepared" as const, summary: "Changed the helper" } };
    expect(repairCaseFinding(prepared, job)).toBe("Original failure finding");
    expect(repairCaseNextAction(prepared, job)).toMatchObject({ title: "Proposed change", text: "Changed the helper", note: expect.stringContaining("Validation has not run") });
  });
  it.each(["blocked", "no_change"] as const)("does not describe %s outcomes as successful fixes", (status) => {
    const saved = { ...item, preparation: { status, summary: "Saved preparation outcome" } };
    expect(repairCaseOutcome(saved, job)).not.toBe("Change prepared");
    expect(repairCaseNextAction(saved, job).text).toBe("Saved preparation outcome");
    expect(repairCaseNextAction(saved, job).note).toContain("No automation change");
  });
  it.each(["cancelled", "failed", "needs_human"] as const)("does not promise preparation for a stopped %s job", (status) => {
    expect(repairCaseNextAction(item, { ...job, status, repairRequested: true }).text).toContain("continue locally");
  });
  it("requires completed investigation before suggesting preparation", () => {
    expect(repairCaseNextAction(item, { ...job, status: "running" }).text).toContain("Wait for");
    expect(repairCaseNextAction(item, job).text).toContain("Create draft PR");
  });
  it.each(["retry", "already_fixed"] as const)("does not claim %s validates a scenario", (action) => {
    expect(repairCaseNextAction({ ...item, finding: { ...item.finding!, action } }, job).text).toMatch(/no rerun has been started/i);
  });
  it("preserves historical and excluded case caveats", () => {
    expect(repairCaseFinding({ ...item, historicalFinding: true }, job)).toContain("Individual findings were not recorded");
    expect(repairCaseFinding({ ...item, investigationStatus: "excluded_by_limit" }, job)).toContain("No automatic follow-up");
  });
  it("prioritizes a blocked case for review", () => {
    expect(initialRepairCase([item, { ...item, itemId: 2, preparation: { status: "blocked", summary: "Blocked" } }])).toBe(2);
  });
  it("links only to the saved result in this project and run", () => {
    const path = "/projects/2/test-runs/161/test-cases/14?build=5&item=23";
    expect(repairCaseResultPath({ ...item, resultsPath: path }, job)).toBe(path);
    for (const resultsPath of ["javascript:alert(1)", "//example.com", "/projects/3/test-runs/161/test-cases/14", "/projects/2/test-runs/161/test-cases/14/../15", "https://example.com"])
      expect(repairCaseResultPath({ ...item, resultsPath }, job)).toBeNull();
  });
  it("requires valid repository, commit, and source references", () => {
    expect(repairCaseSources(item, job)[0].href).toContain("/blob/" + "a".repeat(40));
    expect(repairCaseSources(item, { ...job, repositoryOwner: "../evil" })).toEqual([]);
    expect(repairCaseSources(item, { ...job, sourceCommit: "main" })).toEqual([]);
    expect(repairCaseSources({ ...item, finding: { ...item.finding!, sourceReferences: [{ path: "../secret", line: 1 }] } }, job)).toEqual([]);
  });
});
