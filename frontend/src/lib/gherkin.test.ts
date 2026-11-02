import { describe, it, expect } from "vitest";
import {
  colorizeStep,
  parseSteps,
  extractFirstScenarioTitle,
  extractLeadingCommentsBeforeFirstScenario,
  extractExamplesHeaders,
  diffExamplesHeaders,
  renameExampleColumn,
  parseFeatureFile,
  compileScenarioOutline,
  parseStepsWithTables,
  expandEmbeddedCalls,
  validateGherkinContent,
  findUnclosedDocString,
  expandItemScenarioCount,
  formatGherkin,
  injectTagsIntoContent,
  deriveItemRowStatus,
  deriveOutlineParentStatus,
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

  describe("extractExamplesHeaders", () => {
    it("returns the column headers of the first Examples block", () => {
      const content = `Scenario Outline: feed <food>
  Given I feed <food>
  Examples:
    | food |
    | apple |`;
      expect(extractExamplesHeaders(content)).toEqual(["food"]);
    });

    it("returns multiple column headers in order", () => {
      const content = `Scenario Outline: sum
  Given <a> + <b>
  Examples:
    | a | b |
    | 1 | 2 |`;
      expect(extractExamplesHeaders(content)).toEqual(["a", "b"]);
    });

    it("returns null when no Examples block exists", () => {
      expect(extractExamplesHeaders("Scenario: plain\n  Given x")).toBeNull();
      expect(extractExamplesHeaders("")).toBeNull();
    });

    it("returns empty array when Examples: exists but no header row yet", () => {
      const content = `Scenario Outline: feed
  Given x
  Examples:`;
      expect(extractExamplesHeaders(content)).toEqual([]);
    });
  });

  describe("diffExamplesHeaders", () => {
    it("returns renames for cells at the same position whose names differ", () => {
      expect(diffExamplesHeaders(["a", "b", "c"], ["a", "x", "c"])).toEqual([["b", "x"]]);
    });

    it("returns multiple renames when several columns change", () => {
      expect(diffExamplesHeaders(["a", "b"], ["x", "y"])).toEqual([
        ["a", "x"],
        ["b", "y"],
      ]);
    });

    it("ignores inserts at the tail", () => {
      expect(diffExamplesHeaders(["a"], ["a", "b"])).toEqual([]);
    });

    it("ignores deletes at the tail", () => {
      expect(diffExamplesHeaders(["a", "b"], ["a"])).toEqual([]);
    });

    it("returns empty when headers are identical", () => {
      expect(diffExamplesHeaders(["a", "b"], ["a", "b"])).toEqual([]);
    });
  });

  describe("renameExampleColumn", () => {
    const outlineWithOneCol = [
      'Scenario Outline: feed <food>',
      '  Given I feed <food>',
      '  When I give <food> to the cat',
      '  Examples:',
      '    | food |',
      '    | apple |',
      '    | banana |',
    ].join('\n');

    it("rewrites the Examples header cell and every <oldName> placeholder", () => {
      const updated = renameExampleColumn(outlineWithOneCol, 'food', 'meal');
      expect(updated).toContain('Scenario Outline: feed <meal>');
      expect(updated).toContain('Given I feed <meal>');
      expect(updated).toContain('When I give <meal> to the cat');
      expect(updated).toContain('| meal |');
      expect(updated).not.toContain('<food>');
    });

    it("leaves data row values untouched", () => {
      const updated = renameExampleColumn(outlineWithOneCol, 'food', 'meal');
      expect(updated).toContain('| apple |');
      expect(updated).toContain('| banana |');
    });

    it("renames a single column in a multi-column table", () => {
      const content = [
        'Scenario Outline: sum',
        '  Given <a> + <b>',
        '  Examples:',
        '    | a | b |',
        '    | 1 | 2 |',
      ].join('\n');
      const updated = renameExampleColumn(content, 'b', 'c');
      expect(updated).toContain('Given <a> + <c>');
      expect(updated).toContain('| a | c |');
      expect(updated).not.toContain('<b>');
    });

    it("renames only the targeted column, leaving others untouched", () => {
      const content = [
        'Scenario Outline: sum',
        '  Given <a> + <b>',
        '  Examples:',
        '    | a | b |',
        '    | 1 | 2 |',
      ].join('\n');
      const updated = renameExampleColumn(content, 'a', 'x');
      expect(updated).toContain('Given <x> + <b>');
      expect(updated).toContain('| x | b |');
    });

    it("returns content unchanged when oldName is empty", () => {
      expect(renameExampleColumn(outlineWithOneCol, '', 'meal')).toBe(outlineWithOneCol);
    });

    it("returns content unchanged when oldName === newName", () => {
      expect(renameExampleColumn(outlineWithOneCol, 'food', 'food')).toBe(outlineWithOneCol);
    });

    it("returns content unchanged when no Examples block exists", () => {
      const content = `Scenario: plain
  Given nothing`;
      expect(renameExampleColumn(content, 'food', 'meal')).toBe(content);
    });

    it("returns content unchanged when oldName is not in the headers", () => {
      const content = [
        'Scenario Outline: feed <food>',
        '  Examples:',
        '    | food |',
        '    | apple |',
      ].join('\n');
      expect(renameExampleColumn(content, 'nope', 'meal')).toBe(content);
    });

    it("skips placeholder rename when <newName> already exists (avoids collisions)", () => {
      const content = [
        'Scenario Outline: feed',
        '  Given I use <food> with <meal>',
        '  Examples:',
        '    | food |',
        '    | apple |',
      ].join('\n');
      const updated = renameExampleColumn(content, 'food', 'meal');
      // Header cell IS updated.
      expect(updated).toContain('| meal |');
      // But the placeholder rename is skipped because <meal> already existed,
      // so the step line keeps its <food> placeholder verbatim.
      expect(updated).toContain('Given I use <food> with <meal>');
      expect(updated).not.toContain('<food> in the cell ');
    });

    it("applies only to the FIRST Examples table", () => {
      const content = [
        'Scenario Outline: first',
        '  Given <food>',
        '  Examples:',
        '    | food |',
        '    | apple |',
        '  Scenario Outline: second',
        '  Given <food>',
        '  Examples:',
        '    | food |',
        '    | pear |',
      ].join('\n');
      const updated = renameExampleColumn(content, 'food', 'meal');
      // First table header rewritten, both <food> placeholders in the body updated.
      const mealCount = (updated.match(/<meal>/g) ?? []).length;
      expect(mealCount).toBe(2);
      // Second table header is NOT rewritten.
      const secondHeaderIdx = updated.lastIndexOf('| food |');
      expect(secondHeaderIdx).toBeGreaterThan(0);
      const tail = updated.slice(secondHeaderIdx);
      expect(tail).toContain('| food |');
      expect(tail).toContain('| pear |');
      expect(tail).not.toContain('| meal |');
    });

    it("handles headers with extra whitespace around pipes", () => {
      const content = [
        'Scenario Outline: feed <food>',
        '  Given <food>',
        '  Examples:',
        '    |   food   |',
        '    | apple |',
      ].join('\n');
      const updated = renameExampleColumn(content, 'food', 'meal');
      expect(updated).toContain('Given <meal>');
      // Header line is reconstructed with consistent spacing.
      expect(updated).toContain('| meal |');
      expect(updated).not.toContain('|   food   |');
    });

    it("still propagates placeholder rename when the header is already the new name", () => {
      // Simulates the user typing the new header in one go (no per-char
      // intermediate state). The header is already `| meal |`, but the
      // placeholders still say `<food>` and need to be rewritten.
      const content = [
        'Scenario Outline: feed <food>',
        '  Given I feed <food>',
        '  Examples:',
        '    | meal |',
        '    | apple |',
      ].join('\n');
      const updated = renameExampleColumn(content, 'food', 'meal');
      expect(updated).toContain('Given I feed <meal>');
      expect(updated).toContain('Scenario Outline: feed <meal>');
      // Header kept (already newName).
      expect(updated).toContain('| meal |');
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

    it("keeps the next scenario's tags off the previous body", () => {
      const text = `@feature
Feature: Webhooks

  @P0 @TC-1
  Scenario: first
    Given a step

  @P0 @TC-2
  Scenario Outline: second
    Given <value>
    Examples:
      | value |
      | one   |`;
      const result = parseFeatureFile(text);
      expect(result.featureTags).toEqual(["feature"]);
      expect(result.scenarios).toHaveLength(2);
      expect(result.scenarios[0].tags).toEqual(["P0", "TC-1"]);
      expect(result.scenarios[0].content).not.toContain("@P0 @TC-2");
      expect(result.scenarios[0].content).toContain("Given a step");
      expect(result.scenarios[1].tags).toEqual(["P0", "TC-2"]);
      expect(result.scenarios[1].title).toBe("second");
    });

    it("accepts an outline whose only problem is a trailing tag line", () => {
      const content = [
        "Scenario Outline: Webhook",
        "  Given x",
        "  Examples:",
        "    | event |",
        "    | ok |",
        "@HighPriority",
      ].join("\n");
      expect(validateGherkinContent(content)).toBeNull();
    });

    it("still rejects a tag after Examples when a step follows", () => {
      const content = [
        "Scenario Outline: Webhook",
        "  Given x",
        "  Examples:",
        "    | event |",
        "    | ok |",
        "  @HighPriority",
        "  And another step",
      ].join("\n");
      expect(validateGherkinContent(content)).toMatch(/@HighPriority is placed after the Examples table/);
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
    it("does not compile retired _idx overrides", () => {
      expect(compileScenarioOutline('Scenario Outline: field\n Given <field>\nExamples:\n | _idx | field |\n | 0 | Case Number |\n | 2 | Tracking ID |')).toBeNull();
    });

    it("preserves positional indexes across Examples blocks", () => {
      const rows = compileScenarioOutline('Scenario Outline: field\n Given <field>\nExamples:\n | field |\n | Case Number |\n | Subject |\nExamples: more\n | field |\n | Tracking ID |');
      expect(rows!.map((row) => row.outlineIdx)).toEqual([0, 1, 2]);
      expect(rows![2].rowData.field).toBe('Tracking ID');
    });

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

  describe("validateGherkinContent and doc strings", () => {
    const issue195 = [
      "Scenario Outline: Check <check>",
      "  Given a payload",
      '    """',
      "    payload <check>",
      "  Examples:",
      "    | check |",
      "    | yes   |",
    ].join("\n");

    it("flags unclosed Doc Strings", () => {
      expect(validateGherkinContent(issue195)).toMatch(/Unclosed Doc String/);
    });

    it("returns null Examples preview for unclosed Doc Strings", () => {
      expect(compileScenarioOutline(issue195)).toBeNull();
    });

    it("rejects mismatched outline placeholders", () => {
      const content = [
        "Scenario Outline: Verify a check",
        "  Given I verify <check>",
        "  Examples:",
        "    | other |",
        "    | yes   |",
      ].join("\n");
      expect(validateGherkinContent(content)).toMatch(/placeholder <check>/);
    });

    it("ignores Examples inside a closed Doc String", () => {
      const content = [
        "Scenario Outline: Check <check>",
        "  Given a payload",
        '    """',
        "    Examples:",
        "    | fake |",
        '    """',
        "  Examples:",
        "    | check |",
        "    | yes   |",
      ].join("\n");
      expect(compileScenarioOutline(content)).toHaveLength(1);
      expect(findUnclosedDocString(content)).toBeNull();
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

  describe("deriveOutlineParentStatus", () => {
    it("returns not_executed when every child is untouched", () => {
      expect(deriveOutlineParentStatus([
        { executionStatus: "not_executed" },
        { executionStatus: "not_executed" },
      ])).toBe("not_executed");
    });

    it("returns in_progress when some children are still untouched", () => {
      expect(deriveOutlineParentStatus([
        { executionStatus: "passed" },
        { executionStatus: "not_executed" },
      ])).toBe("in_progress");
    });

    it("returns completed for mixed terminal child statuses", () => {
      expect(deriveOutlineParentStatus([
        { executionStatus: "passed" },
        { executionStatus: "failed" },
      ])).toBe("completed");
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

    it("excludes the structural outline parent and counts each child once", () => {
      const summary = summarizeItemsExpanded([
        { executionStatus: "completed", snapshotSteps: { rawContent: outlineContent }, parentOutlineId: null, outlineIdx: null },
        { executionStatus: "passed", snapshotSteps: { rawContent: "Scenario: feed apple" }, parentOutlineId: 10, outlineIdx: 0 },
        { executionStatus: "passed", snapshotSteps: { rawContent: "Scenario: feed banana" }, parentOutlineId: 10, outlineIdx: 1 },
        { executionStatus: "failed", snapshotSteps: { rawContent: "Scenario: feed cherry" }, parentOutlineId: 10, outlineIdx: 2 },
      ]);
      expect(summary.total).toBe(3);
      expect(summary.executed).toBe(3);
      expect(summary.counts).toEqual({ passed: 2, failed: 1 });
    });

    it("an empty retained parent contributes zero", () => {
      const summary = summarizeItemsExpanded([
        { executionStatus: "not_executed", snapshotSteps: { rawContent: outlineContent }, parentOutlineId: null, outlineIdx: null },
      ]);
      expect(summary).toEqual({ total: 0, executed: 0, counts: {} });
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
    it("returns the resolved child execution status", () => {
      expect(deriveItemRowStatus({ executionStatus: "in_progress" }, 0)).toBe("in_progress");
    });
  });

  describe("extractLeadingCommentsBeforeFirstScenario", () => {
    it("returns the comment block directly above the first scenario", () => {
      const content = "# Covers the login flow\n# for registered users\nScenario: login\n  Given a user";
      expect(extractLeadingCommentsBeforeFirstScenario(content)).toBe(
        "Covers the login flow\nfor registered users",
      );
    });

    it("works inside a full feature file", () => {
      const content = "Feature: Auth\n\n  # happy path only\n  Scenario: login\n    Given a user";
      expect(extractLeadingCommentsBeforeFirstScenario(content)).toBe("happy path only");
    });

    it("stops at a blank line — detached comments are not a description", () => {
      const content = "# file header\n\nScenario: login\n  Given a user";
      expect(extractLeadingCommentsBeforeFirstScenario(content)).toBe("");
    });

    it("ignores comments that only precede the Feature line", () => {
      const content = "# about the feature\nFeature: Auth\n  Scenario: login";
      expect(extractLeadingCommentsBeforeFirstScenario(content)).toBe("");
    });

    it("only reads the first scenario's comments", () => {
      const content = "Scenario: first\n  Given a\n# second only\nScenario: second";
      expect(extractLeadingCommentsBeforeFirstScenario(content)).toBe("");
    });

    it("handles comments without a space after the hash", () => {
      const content = "#tight comment\nScenario: login";
      expect(extractLeadingCommentsBeforeFirstScenario(content)).toBe("tight comment");
    });

    it("returns empty for content without scenarios", () => {
      expect(extractLeadingCommentsBeforeFirstScenario("# just notes")).toBe("");
      expect(extractLeadingCommentsBeforeFirstScenario("")).toBe("");
    });
  });
});
