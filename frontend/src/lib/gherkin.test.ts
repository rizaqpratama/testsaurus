import { describe, it, expect } from "vitest";
import {
  colorizeStep,
  parseSteps,
  extractFirstScenarioTitle,
  parseFeatureFile,
  compileScenarioOutline,
  parseStepsWithTables,
  parseEmbeddedCalls,
  expandEmbeddedCalls,
  expandItemScenarioCount,
  formatGherkin,
  injectTagsIntoContent,
  deriveItemRowStatus,
  summarizeItemsExpanded,
  type StepWithTable,
} from "./gherkin";
import type { Tag } from "@/types";

describe("gherkin", () => {
  // ─── colorizeStep ─────────────────────────────────────────────────────────

  describe("colorizeStep", () => {
    it("extracts Given keyword and colorClass", () => {
      const result = colorizeStep("  Given a user is logged in");
      expect(result).toEqual({
        keyword: "Given",
        colorClass: "given",
        rest: "a user is logged in",
        indent: "  ",
      });
    });

    it("extracts When keyword", () => {
      const result = colorizeStep("When I click the button");
      expect(result.keyword).toBe("When");
      expect(result.colorClass).toBe("when");
    });

    it("extracts Then keyword", () => {
      const result = colorizeStep("Then I see the modal");
      expect(result.keyword).toBe("Then");
      expect(result.colorClass).toBe("then");
    });

    it("handles And and But as neutral", () => {
      expect(colorizeStep("And something happens").colorClass).toBe("and");
      expect(colorizeStep("But something else").colorClass).toBe("but");
    });

    it("returns neutral for non-step lines", () => {
      const result = colorizeStep("Feature: Login");
      expect(result.keyword).toBeNull();
      expect(result.colorClass).toBe("");
    });

    it("is case-insensitive for keywords", () => {
      const r1 = colorizeStep("GIVEN something");
      const r2 = colorizeStep("given something");
      expect(r1.keyword).toBe("GIVEN");
      expect(r1.colorClass).toBe(r2.colorClass);
    });
  });

  // ─── parseSteps ────────────────────────────────────────────────────────────

  describe("parseSteps", () => {
    it("extracts all step lines", () => {
      const content = `Given a user exists
When they log in
Then they see the dashboard`;
      const steps = parseSteps(content);
      expect(steps).toHaveLength(3);
      expect(steps[0]).toContain("Given a user exists");
    });

    it("filters out non-step lines", () => {
      const content = `Feature: Login
Given a user exists
Background: some setup
When they log in
Scenario: test`;
      const steps = parseSteps(content);
      expect(steps).toHaveLength(2);
    });

    it("handles steps with different whitespace", () => {
      const content = `  Given one
\tWhen two`;
      const steps = parseSteps(content);
      expect(steps).toHaveLength(2);
    });
  });

  describe("extractFirstScenarioTitle", () => {
    it("extracts a Scenario title from scenario-only content", () => {
      expect(extractFirstScenarioTitle("Scenario: user signs up\n  Given a user")).toBe("user signs up");
    });

    it("extracts a Scenario Outline title and keeps the placeholders", () => {
      const content = `Scenario Outline: feed <food>
  Given I feed <food>
  Examples:
    | food |
    | apple |
    | banana |`;
      expect(extractFirstScenarioTitle(content)).toBe("feed <food>");
    });

    it("returns the title from a full Feature file", () => {
      const content = `Feature: Login
  Scenario: user logs in
    Given a user exists`;
      expect(extractFirstScenarioTitle(content)).toBe("user logs in");
    });

    it("returns empty string when no scenario is present", () => {
      expect(extractFirstScenarioTitle("Feature: Login\n  Background:\n    Given x")).toBe("");
      expect(extractFirstScenarioTitle("")).toBe("");
      expect(extractFirstScenarioTitle("Just free-form text\nwith no scenario")).toBe("");
    });

    it("handles Example keyword", () => {
      expect(extractFirstScenarioTitle("Example: basic\n  Given something")).toBe("basic");
    });

    it("returns the first scenario when multiple are present", () => {
      const content = `Scenario: first
  Given x
Scenario: second
  Given y`;
      expect(extractFirstScenarioTitle(content)).toBe("first");
    });
  });

  // ─── parseFeatureFile ─────────────────────────────────────────────────────

  describe("parseFeatureFile", () => {
    it("extracts feature title", () => {
      const text = `Feature: Login
  Scenario: user logs in
    Given a user exists`;
      const result = parseFeatureFile(text);
      expect(result.featureTitle).toBe("Login");
    });

    it("extracts background block", () => {
      const text = `Feature: Login

  Background:
    Given a user exists

  Scenario: login
    When they log in`;
      const result = parseFeatureFile(text);
      expect(result.background).toContain("Background:");
      expect(result.background).toContain("Given a user exists");
    });

    it("extracts scenarios with titles", () => {
      const text = `Feature: Login
  Scenario: successful login
    Given a user exists
  Scenario: failed login
    Given a user is locked`;
      const result = parseFeatureFile(text);
      expect(result.scenarios).toHaveLength(2);
      expect(result.scenarios[0].title).toBe("successful login");
      expect(result.scenarios[1].title).toBe("failed login");
    });

    it("handles Scenario Outline", () => {
      const text = `Feature: Calc
  Scenario Outline: add numbers
    Given I have <a> and <b>
    Examples:
      | a | b |
      | 1 | 2 |`;
      const result = parseFeatureFile(text);
      expect(result.scenarios[0].title).toBe("add numbers");
    });

    it("handles Example keyword", () => {
      const text = `Feature: Test
  Example: basic
    Given something`;
      const result = parseFeatureFile(text);
      expect(result.scenarios[0].title).toBe("basic");
    });

    it("handles untitled scenario", () => {
      const text = `Feature: Test
  Scenario:
    Given something`;
      const result = parseFeatureFile(text);
      expect(result.scenarios[0].title).toBe("");
    });

    it("handles missing feature", () => {
      const result = parseFeatureFile("No feature here");
      expect(result.featureTitle).toBe("");
    });

    it("handles Rule as block boundary", () => {
      const text = `Feature: Test
  Rule: first rule
    Scenario: in rule
      Given x
  Scenario: outside rule
    Given y`;
      const result = parseFeatureFile(text);
      expect(result.scenarios).toHaveLength(2);
      expect(result.scenarios[0].title).toBe("in rule");
      expect(result.scenarios[1].title).toBe("outside rule");
    });
  });

  // ─── compileScenarioOutline ───────────────────────────────────────────────

  describe("compileScenarioOutline", () => {
    it("returns null for regular scenario", () => {
      const content = `Scenario: basic
  Given a`;
      expect(compileScenarioOutline(content)).toBeNull();
    });

    it("compiles single row", () => {
      const content = `Scenario Outline: add
  Given I have <a> and <b>
Examples:
  | a | b |
  | 1 | 2 |`;
      const result = compileScenarioOutline(content);
      expect(result).toHaveLength(1);
      expect(result![0].title).toBe("add");
      expect(result![0].steps[0]).toContain("I have 1 and 2");
      expect(result![0].rowData).toEqual({ a: "1", b: "2" });
    });

    it("compiles multiple rows", () => {
      const content = `Scenario Outline: add
  Given I have <a> and <b>
Examples:
  | a | b |
  | 1 | 2 |
  | 3 | 4 |`;
      const result = compileScenarioOutline(content);
      expect(result).toHaveLength(2);
      expect(result![0].rowData.a).toBe("1");
      expect(result![1].rowData.a).toBe("3");
    });

    it("handles docstring in step", () => {
      const content = `Scenario Outline: with doc
  Given I have a document
    """
    <text>
    """
Examples:
  | text |
  | hello |`;
      const result = compileScenarioOutline(content);
      expect(result![0].steps[0]).toContain("Given I have a document");
    });
  });

  // ─── parseStepsWithTables ─────────────────────────────────────────────────

  describe("parseStepsWithTables", () => {
    it("extracts step text", () => {
      const content = `Given a user exists`;
      const steps = parseStepsWithTables(content);
      expect(steps).toHaveLength(1);
      expect(steps[0].text).toContain("Given a user exists");
    });

    it("extracts datatable rows", () => {
      const content = `Given users:
  | name | email |
  | Alice | alice@test.com |`;
      const steps = parseStepsWithTables(content);
      expect(steps[0].table).toHaveLength(2);
      expect(steps[0].table![0]).toEqual(["name", "email"]);
      expect(steps[0].table![1]).toEqual(["Alice", "alice@test.com"]);
    });

    it("extracts docstring", () => {
      const content = `Given I have
    """
    some content
    more content
    """`;
      const steps = parseStepsWithTables(content);
      expect(steps[0].docString?.delimiter).toBe('"""');
      expect(steps[0].docString?.content).toContain("some content");
    });

    it("handles docstring with media type", () => {
      const content = 'Given I have\n    """application/json\n    {"key":"value"}\n    """';
      const steps = parseStepsWithTables(content);
      expect(steps[0].docString?.mediaType).toBe("application/json");
    });

    it("handles triple backtick docstring", () => {
      const content = "Given I have\n    ```\n    code\n    ```";
      const steps = parseStepsWithTables(content);
      expect(steps[0].docString?.delimiter).toBe("```");
    });

    it("returns empty array for non-step content", () => {
      const steps = parseStepsWithTables("Feature: Test\nBackground:");
      expect(steps).toHaveLength(0);
    });
  });

  // ─── parseEmbeddedCalls ───────────────────────────────────────────────────

  describe("parseEmbeddedCalls", () => {
    it("extracts call names", () => {
      const content = `When call("my scenario")
And call("another one")`;
      const calls = parseEmbeddedCalls(content);
      expect(calls).toEqual(["my scenario", "another one"]);
    });

    it("returns empty array when no calls", () => {
      const calls = parseEmbeddedCalls("Given a normal step");
      expect(calls).toEqual([]);
    });

    it("is case-insensitive for call keyword", () => {
      const calls = parseEmbeddedCalls('WHEN CALL("test")');
      expect(calls).toEqual(["test"]);
    });
  });

  // ─── expandEmbeddedCalls ──────────────────────────────────────────────────

  describe("expandEmbeddedCalls", () => {
    it("returns original step when not a call", () => {
      const steps: StepWithTable[] = [{ text: "Given a user exists" }];
      const result = expandEmbeddedCalls(steps, new Map());
      expect(result[0].text).toContain("Given a user exists");
      expect(result[0].fromEmbedded).toBeUndefined();
    });

    it("expands call to embedded steps", () => {
      const steps: StepWithTable[] = [{ text: 'When call("login")' }];
      const embeddedMap = new Map([["login", ["Given a user exists", "When they log in"]]]);
      const result = expandEmbeddedCalls(steps, embeddedMap);
      expect(result).toHaveLength(2);
      expect(result[0].fromEmbedded).toBe("login");
    });

    it("marks missing embedded scenario", () => {
      const steps: StepWithTable[] = [{ text: 'When call("nonexistent")' }];
      const result = expandEmbeddedCalls(steps, new Map());
      expect(result[0].isMissing).toBe(true);
    });

    it("detects circular reference", () => {
      const steps: StepWithTable[] = [{ text: 'When call("a")' }];
      const embeddedMap = new Map<string, string[]>();
      embeddedMap.set("a", ['Then call("b")']);
      embeddedMap.set("b", ['Then call("a")']);
      const result = expandEmbeddedCalls(steps, embeddedMap);
      expect(result[0].isMissing).toBe(true);
    });

    it("respects maxDepth limit", () => {
      const steps: StepWithTable[] = [{ text: 'When call("deep")' }];
      const deepSteps: string[] = [];
      for (let i = 0; i < 15; i++) {
        deepSteps.push(`Given step ${i}`);
      }
      const embeddedMap = new Map([["deep", deepSteps]]);
      const result = expandEmbeddedCalls(steps, embeddedMap, new Set(), 0);
      expect(result).toHaveLength(1);
    });

    it("carries forward table and docString on non-call steps", () => {
      const steps: StepWithTable[] = [
        {
          text: "Given a normal step",
          table: [["col"]],
          docString: { delimiter: '"""', content: "doc" },
        },
      ];
      const result = expandEmbeddedCalls(steps, new Map());
      expect(result[0].table).toEqual([["col"]]);
      expect(result[0].docString?.content).toBe("doc");
    });
  });

  // ─── formatGherkin ────────────────────────────────────────────────────────

  describe("formatGherkin", () => {
    it("handles CRLF line endings", () => {
      const result = formatGherkin("Given step 1\r\nAnd step 2");
      expect(result).toContain("Given step 1");
      expect(result).toContain("And step 2");
    });

    it("indents scenario in feature file mode", () => {
      const content = `Feature: Test
Scenario: basic
  Given step`;
      const result = formatGherkin(content);
      const lines = result.split("\n");
      expect(lines[1]).toMatch(/^  Scenario/);
    });

    it("keeps scenario at column 0 in scenario-only mode", () => {
      const content = `Scenario: basic
  Given step`;
      const result = formatGherkin(content);
      const lines = result.split("\n");
      expect(lines[0]).toBe("Scenario: basic");
    });

    it("indents steps appropriately", () => {
      const content = `Scenario: test
Given step one
And step two`;
      const result = formatGherkin(content);
      expect(result).toContain("  Given step one");
    });

    it("handles datatable formatting", () => {
      const content = `Scenario: test
  Given users:
  | name | email |`;
      const result = formatGherkin(content);
      expect(result).toContain("| name | email |");
    });

    it("preserves tags", () => {
      const content = `Feature: Test
  @tag1 @tag2
  Scenario: test
    Given step`;
      const result = formatGherkin(content);
      expect(result).toContain("@tag1 @tag2");
    });

    it("strips trailing blank lines", () => {
      const result = formatGherkin("Given step\n\n\n");
      expect(result).not.toMatch(/\n$/);
    });

    it("collapses multiple blank lines", () => {
      const result = formatGherkin("Given step\n\n\n\nGiven next");
      const blanks = result.match(/\n\n/g);
      expect(blanks).toHaveLength(1);
    });
  });

  // ─── injectTagsIntoContent ────────────────────────────────────────────────

  describe("injectTagsIntoContent", () => {
    it("injects tags before scenario", () => {
      const content = `Scenario: basic
  Given step`;
      const tags: Tag[] = [{ id: 1, name: "priority", color: "#fff", projectId: 1 }];
      const result = injectTagsIntoContent(content, tags);
      expect(result).toContain("@priority");
      expect(result).toContain("Scenario: basic");
    });

    it("handles multiple tags", () => {
      const content = `Scenario: test\n  Given x`;
      const tags: Tag[] = [
        { id: 1, name: "tag1", color: "#000", projectId: 1 },
        { id: 2, name: "tag2", color: "#fff", projectId: 1 },
      ];
      const result = injectTagsIntoContent(content, tags);
      expect(result).toContain("@tag1 @tag2");
    });

    it("returns content unchanged when no tags", () => {
      const content = `Scenario: test\n  Given x`;
      const result = injectTagsIntoContent(content, []);
      expect(result).toBe(content);
    });

    it("returns content unchanged when no scenario", () => {
      const content = `Given step`;
      const tags: Tag[] = [{ id: 1, name: "tag", color: "#000", projectId: 1 }];
      const result = injectTagsIntoContent(content, tags);
      expect(result).toBe(content);
    });

    it("handles Scenario Outline", () => {
      const content = `Scenario Outline: test
  Given <x>
Examples:
  | x |
  | y |`;
      const tags: Tag[] = [{ id: 1, name: "outline", color: "#fff", projectId: 1 }];
      const result = injectTagsIntoContent(content, tags);
      expect(result).toContain("@outline");
    });
  });

  describe("summarizeItemsExpanded", () => {
    const outlineContent = [
      "Scenario Outline: feed",
      "Given I feed <food>",
      "Examples:",
      "| food |",
      "| apple |",
      "| banana |",
      "| cherry |",
    ].join("\n");

    it("uses legacy executionStatus when outlineExecutionStatuses is missing", () => {
      const summary = summarizeItemsExpanded([
        { executionStatus: "passed", snapshotSteps: { rawContent: outlineContent } },
      ]);
      expect(summary.total).toBe(3);
      expect(summary.executed).toBe(3);
      expect(summary.counts).toEqual({ passed: 3 });
    });

    it("counts each row individually when outlineExecutionStatuses is set", () => {
      const summary = summarizeItemsExpanded([
        {
          executionStatus: "failed",
          snapshotSteps: { rawContent: outlineContent },
          outlineExecutionStatuses: [
            { row: 0, status: "passed" },
            { row: 1, status: "passed" },
            { row: 2, status: "failed" },
          ],
        },
      ]);
      expect(summary.total).toBe(3);
      expect(summary.executed).toBe(3);
      expect(summary.counts).toEqual({ passed: 2, failed: 1 });
    });

    it("falls back to legacy executionStatus for rows missing from outlineExecutionStatuses", () => {
      const summary = summarizeItemsExpanded([
        {
          executionStatus: "failed",
          snapshotSteps: { rawContent: outlineContent },
          outlineExecutionStatuses: [{ row: 1, status: "passed" }],
        },
      ]);
      expect(summary.counts).toEqual({ failed: 2, passed: 1 });
    });

    it("counts a regular scenario as 1", () => {
      const summary = summarizeItemsExpanded([
        { executionStatus: "passed" },
      ]);
      expect(summary.total).toBe(1);
      expect(summary.counts).toEqual({ passed: 1 });
    });
  });

  describe("expandItemScenarioCount", () => {
    it("returns 1 for plain scenario content", () => {
      const summary = summarizeItemsExpanded([
        { executionStatus: "passed" },
      ]);
      expect(expandItemScenarioCount(null)).toBe(1);
      expect(expandItemScenarioCount({ rawContent: "Scenario: x\nGiven y" })).toBe(1);
    });
  });

  describe("deriveItemRowStatus", () => {
    it("returns outlineExecutionStatuses entry when present", () => {
      expect(
        deriveItemRowStatus(
          { executionStatus: "not_executed", outlineExecutionStatuses: [{ row: 0, status: "passed" }] },
          0,
        ),
      ).toBe("passed");
    });

    it("falls back to per-row step statuses when outlineExecutionStatuses is empty", () => {
      expect(
        deriveItemRowStatus(
          {
            executionStatus: "not_executed",
            stepStatuses: [{ index: 0, status: "passed", outlineRow: 1 }],
          },
          1,
        ),
      ).toBe("passed");
    });

    it("derives failed from any failed step in the row", () => {
      expect(
        deriveItemRowStatus(
          {
            executionStatus: "not_executed",
            stepStatuses: [
              { index: 0, status: "passed", outlineRow: 0 },
              { index: 1, status: "failed", outlineRow: 0 },
            ],
          },
          0,
        ),
      ).toBe("failed");
    });

    it("returns item.executionStatus when no row data is present", () => {
      expect(deriveItemRowStatus({ executionStatus: "in_progress" }, 0)).toBe("in_progress");
    });

    it("parses string-encoded stepStatuses", () => {
      expect(
        deriveItemRowStatus(
          {
            executionStatus: "not_executed",
            stepStatuses: JSON.stringify([{ index: 0, status: "passed", outlineRow: 0 }]),
          },
          0,
        ),
      ).toBe("passed");
    });
  });

  describe("summarizeItemsExpanded", () => {
    it("counts each Examples row individually from stepStatuses (no outlineExecutionStatuses set)", () => {
      const summary = summarizeItemsExpanded([
        {
          executionStatus: "not_executed",
          snapshotSteps: { rawContent: "Scenario Outline: feed\nGiven x <food>\nExamples:\n| food |\n| a |\n| b |" },
          stepStatuses: [
            { index: 0, status: "passed", outlineRow: 0 },
            { index: 0, status: "failed", outlineRow: 1 },
          ],
        },
      ]);
      expect(summary.total).toBe(2);
      expect(summary.executed).toBe(2);
      expect(summary.counts).toEqual({ passed: 1, failed: 1 });
    });
  });
});
