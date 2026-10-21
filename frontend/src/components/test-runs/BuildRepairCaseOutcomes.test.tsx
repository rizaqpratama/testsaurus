import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { BuildRepairCaseOutcomes } from "./BuildRepairCaseOutcomes";
import type { AutomationRepairJob } from "@/lib/api/automation-repairs";

const finding = { cause: "environment" as const, baselineState: "unknown" as const, action: "investigate" as const, repeatability: "unknown" as const, confidence: "medium" as const, summary: "The environment was unavailable.", reasoning: "Full investigation reasoning", evidence: ["First evidence", "Second evidence", "Third evidence"], limitations: ["No rerun performed"] };
const cases = Array.from({ length: 45 }, (_, i) => ({ itemId: i + 1, refId: `TC-${i + 1}`, title: `Scenario ${i + 1}`, outlineIndex: null, steps: [], background: null, errorLog: `Raw failure ${i + 1}`, finding, artifacts: [{ id: i, name: "Raw attachment", mimeType: "text/plain", path: "/api/artifacts/log" }], resultsPath: `/projects/1/test-runs/116/test-cases/${i + 1}?build=5&item=${i + 1}`, ...(i < 20 ? { preparation: { status: "prepared" as const, summary: "Adjusted the automation locator." } } : {}) }));
const job = { id: 1, projectId: 1, testRunId: 116, protocolVersion: 2, caseCount: 45, cases } as unknown as AutomationRepairJob;
const row = (id: number) => screen.getByRole("button", { name: new RegExp(`^TC-${id} Scenario ${id} `) });

describe("repair action queue", () => {
  afterEach(cleanup);
  it("opens a case needing action and keeps raw execution evidence in the test result", () => {
    render(<BuildRepairCaseOutcomes job={job} />);
    const detail = screen.getByRole("article", { name: "Finding for TC-21" });
    expect(row(21).getAttribute("aria-expanded")).toBe("true");
    expect(within(detail).getByRole("link", { name: "Open test result" }).getAttribute("href")).toContain("?build=5&item=21");
    expect(screen.queryByText("Raw failure 21")).toBeNull();
    expect(screen.queryByText("Raw attachment")).toBeNull();
    expect(screen.queryByText("Screenshots and attachments")).toBeNull();
    expect(within(detail).getByText("Full analysis").closest("details")?.open).toBe(false);
  });
  it("allows one expanded case or all cases collapsed", () => {
    render(<BuildRepairCaseOutcomes job={job} />);
    fireEvent.click(row(45));
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(row(21).getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(row(45));
    expect(screen.queryByRole("article")).toBeNull();
  });
  it("preserves case expansion and full analysis through a background refresh", () => {
    const view = render(<BuildRepairCaseOutcomes job={job} />);
    fireEvent.click(row(45));
    const panel = screen.getByRole("article", { name: "Finding for TC-45" });
    fireEvent.click(within(panel).getByText("Full analysis"));
    view.rerender(<BuildRepairCaseOutcomes job={{ ...job, cases: [...cases] }} />);
    expect(row(45).getAttribute("aria-expanded")).toBe("true");
    expect(within(panel).getByText("Full analysis").closest("details")?.open).toBe(true);
    expect(within(panel).getByText("Third evidence")).toBeTruthy();
    expect(within(panel).getByText("No rerun performed")).toBeTruthy();
  });
  it("combines filtering and search without opening an unrelated case", () => {
    render(<BuildRepairCaseOutcomes job={job} />);
    fireEvent.change(screen.getByLabelText("Outcome"), { target: { value: "Change prepared" } });
    expect(screen.getByRole("status").textContent).toContain("20 of 45");
    expect(screen.queryByRole("article")).toBeNull();
    fireEvent.change(screen.getByLabelText("Search cases"), { target: { value: "TC-12" } });
    expect(screen.getByRole("status").textContent).toContain("1 of 45");
    fireEvent.click(row(12));
    const detail = screen.getByRole("article", { name: "Finding for TC-12" });
    expect(within(detail).getByText("The environment was unavailable.")).toBeTruthy();
    expect(within(detail).getByRole("heading", { name: "Proposed change" })).toBeTruthy();
    expect(within(detail).getByText("Adjusted the automation locator.")).toBeTruthy();
  });
  it("recovers from empty results without unexpectedly opening a case", () => {
    render(<BuildRepairCaseOutcomes job={job} />);
    fireEvent.change(screen.getByLabelText("Search cases"), { target: { value: "missing case" } });
    expect(screen.getByText("No matching cases")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("status").textContent).toContain("45 of 45");
    expect(screen.queryByRole("article")).toBeNull();
  });
  it("hides a single-option outcome filter and tolerates background outcome changes", () => {
    const view = render(<BuildRepairCaseOutcomes job={{ ...job, cases: cases.slice(0, 2) }} />);
    expect(screen.queryByLabelText("Outcome")).toBeNull();
    view.rerender(<BuildRepairCaseOutcomes job={{ ...job, cases: [cases[20]] }} />);
    expect(screen.getByRole("status").textContent).toContain("1 of 1");
    expect(row(21)).toBeTruthy();
  });
  it("does not invent findings for migrated historical reports", () => {
    render(<BuildRepairCaseOutcomes job={{ ...job, protocolVersion: 1, cases: [{ ...cases[0], finding: undefined, preparation: undefined, historicalFinding: true, historicalInvestigationId: 12 }] }} />);
    expect(screen.getByText(/not a new full-build review/)).toBeTruthy();
    expect(screen.getByText(/historical investigation #12/)).toBeTruthy();
    expect(screen.queryByText("Full analysis")).toBeNull();
  });
  it("explains loaded-case limits and missing result links", () => {
    render(<BuildRepairCaseOutcomes job={{ ...job, cases: [{ ...cases[20], resultsPath: null }], hasMoreCases: true }} />);
    expect(screen.getByText(/Search and filters apply to loaded cases/)).toBeTruthy();
    expect(screen.getByText("Execution details are unavailable for this saved case.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open test result" })).toBeNull();
  });
});
