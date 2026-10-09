import { describe, it, expect } from "vitest";
import { Scope, ALL_SCOPES, SCOPE_GROUPS } from "./scopes";

describe("scopes", () => {
  describe("Scope enum", () => {
    it("has expected number of values", () => {
      const values = Object.values(Scope).filter((v) => typeof v === "string");
      expect(values).toHaveLength(23);
    });

    it("has all expected scope names", () => {
      expect(Scope.READ_TEST_CASES).toBe("READ_TEST_CASES");
      expect(Scope.WRITE_TEST_CASES).toBe("WRITE_TEST_CASES");
      expect(Scope.DELETE_TEST_CASES).toBe("DELETE_TEST_CASES");
      expect(Scope.EXECUTE_TEST_RUNS).toBe("EXECUTE_TEST_RUNS");
    });
  });

  describe("ALL_SCOPES", () => {
    it("contains every Scope value", () => {
      const enumValues = Object.values(Scope);
      expect(ALL_SCOPES).toHaveLength(enumValues.length);
      enumValues.forEach((scope) => {
        expect(ALL_SCOPES).toContain(scope);
      });
    });

    it("has no duplicates", () => {
      const unique = new Set(ALL_SCOPES);
      expect(unique.size).toBe(ALL_SCOPES.length);
    });
  });

  describe("SCOPE_GROUPS", () => {
    it("groups all scopes from ALL_SCOPES", () => {
      const groupedScopes = SCOPE_GROUPS.flatMap((g) => g.scopes);
      expect(groupedScopes).toHaveLength(ALL_SCOPES.length);
    });

    it("has expected group labels", () => {
      const labels = SCOPE_GROUPS.map((g) => g.label);
      expect(labels).toEqual([
        "Project Dashboards",
        "Test Cases",
        "Folders",
        "Test Runs",
        "Tags",
        "Embedded Scenarios",
        "Project Backups",
        "Test Run Archival",
        "Product Knowledge",
      ]);
    });

    it("each group has at least one scope", () => {
      SCOPE_GROUPS.forEach((group) => {
        expect(group.scopes.length).toBeGreaterThan(0);
      });
    });

    it("each scope in groups belongs to ALL_SCOPES", () => {
      SCOPE_GROUPS.forEach((group) => {
        group.scopes.forEach((scope) => {
          expect(ALL_SCOPES).toContain(scope);
        });
      });
    });

    it("Test Runs group includes EXECUTE_TEST_RUNS", () => {
      const testRunsGroup = SCOPE_GROUPS.find((g) => g.label === "Test Runs");
      expect(testRunsGroup?.scopes).toContain(Scope.EXECUTE_TEST_RUNS);
    });

    it("no duplicate scopes across groups", () => {
      const allGrouped = SCOPE_GROUPS.flatMap((g) => g.scopes);
      const unique = new Set(allGrouped);
      expect(unique.size).toBe(allGrouped.length);
    });
  });
});
