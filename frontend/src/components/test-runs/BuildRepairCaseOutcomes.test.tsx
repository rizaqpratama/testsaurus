import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { BuildRepairCaseOutcomes } from "./BuildRepairCaseOutcomes";
import type { AutomationRepairJob } from "@/lib/api/automation-repairs";

const finding = { cause: "environment" as const, baselineState: "unknown" as const, action: "investigate" as const, repeatability: "unknown" as const, confidence: "medium" as const, summary: "The recorded environment was unavailable.", reasoning: "An environment issue is suspected.", evidence: ["Recorded request failed"], limitations: ["No rerun performed"] };
const cases = Array.from({ length: 45 }, (_, i) => ({ itemId: i + 1, refId: `TC-${i + 1}`, title: `Scenario ${i + 1}`, outlineIndex: null, steps: [], background: null, errorLog: `Recorded failure ${i + 1}`, finding, artifacts: [], ...(i < 20 ? { preparation: { itemId: i + 1, status: "prepared" as const, summary: "Adjusted the automation locator." } } : {}) }));
const job = { id: 1, projectId: 1, testRunId: 116, protocolVersion: 2, caseCount: 45, cases } as unknown as AutomationRepairJob;

describe("repair case browser", () => {
  afterEach(cleanup);
  it("prioritizes a case needing action and renders only its evidence", () => {
    render(<BuildRepairCaseOutcomes job={job} />);
    const detail = screen.getByRole("article", { name: "Finding for TC-21" });
    expect(within(detail).getByText("Scenario 21")).toBeTruthy();
    expect(within(detail).getByText("Recorded failure 21").closest("details")?.open).toBe(false);
    expect(screen.queryByText("Recorded failure 1")).toBeNull();
    expect(screen.getByText("Supporting evidence").closest("details")?.open).toBe(false);
    expect(screen.queryByText("Copy case prompt")).toBeNull();
  });
  it("selects a case and preserves it when the report refreshes", () => {
    const view = render(<BuildRepairCaseOutcomes job={job} />);
    fireEvent.click(screen.getByRole("button", { name: /TC-45 Scenario 45/ }));
    expect(screen.getByRole("article", { name: "Finding for TC-45" })).toBeTruthy();
    view.rerender(<BuildRepairCaseOutcomes job={{ ...job, cases: [...cases] }} />);
    expect(screen.getByRole("article", { name: "Finding for TC-45" })).toBeTruthy();
  });
  it("combines outcome filtering and search", () => {
    render(<BuildRepairCaseOutcomes job={job} />);
    fireEvent.change(screen.getByLabelText("Outcome"), { target: { value: "Automation changes prepared" } });
    expect(screen.getByRole("status").textContent).toContain("20 of 45");
    fireEvent.change(screen.getByLabelText("Search cases"), { target: { value: "TC-12" } });
    expect(screen.getByRole("status").textContent).toContain("1 of 45");
    expect(screen.getByRole("article", { name: "Finding for TC-12" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /TC-21 Scenario/ })).toBeNull();
  });
  it("recovers from empty results without showing stale evidence", () => {
    render(<BuildRepairCaseOutcomes job={job} />);
    fireEvent.change(screen.getByLabelText("Search cases"), { target: { value: "missing case" } });
    expect(screen.getByText("No matching cases")).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("status").textContent).toContain("45 of 45");
  });
  it("does not invent findings for historical reports", () => {
    render(<BuildRepairCaseOutcomes job={{ id: 10, protocolVersion: 1, cases: [{ itemId: 1, refId: "TC-1", title: "Scenario", artifacts: [], historicalFinding: true, historicalInvestigationId: 12 }] } as unknown as AutomationRepairJob} />);
    expect(screen.getByText(/not a new full-build review/)).toBeTruthy();
    expect(screen.getByText(/historical investigation #12/)).toBeTruthy();
    expect(screen.queryByText("Agent analysis")).toBeNull();
  });
  it("explains that filtering covers loaded cases only", () => {
    render(<BuildRepairCaseOutcomes job={{ ...job, caseCount: 70, hasMoreCases: true }} />);
    expect(screen.getByText(/Search and filters apply to loaded cases/)).toBeTruthy();
  });
  it("retains artifact URL checks", () => {
    const selected = { ...cases[20], artifacts: [{ id: 1, path: "javascript:alert(1)", name: "Unsafe attachment", mimeType: "text/plain" }] };
    render(<BuildRepairCaseOutcomes job={{ ...job, cases: [selected] }} />);
    expect(screen.getByText("Unsafe attachment · unavailable")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Unsafe attachment/ })).toBeNull();
  });
});
