import { describe, it, expect, vi, beforeEach } from "vitest";
import { useHasScope } from "./useProjectScope";
import { useAppStore } from "@/store";
import { Scope } from "./scopes";

vi.mock("@/store", () => ({
  useAppStore: vi.fn(),
}));

const mockUseAppStore = vi.mocked(useAppStore);

type MockProjectScopeState = {
  currentUser: { isSuperAdmin: boolean; email: string } | null;
  currentProjectScopes: Scope[];
};

describe("useHasScope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockStore = (overrides: Partial<MockProjectScopeState>) => {
    const defaultState: MockProjectScopeState = {
      currentUser: { isSuperAdmin: false, email: "user@test.com" },
      currentProjectScopes: [],
    };
    const state: MockProjectScopeState = { ...defaultState, ...overrides };
    mockUseAppStore.mockImplementation((selector) => selector(state as never));
  };

  it("returns true when user is super admin", () => {
    mockStore({ currentUser: { isSuperAdmin: true, email: "admin@test.com" } });
    const result = useHasScope(Scope.READ_TEST_CASES);
    expect(result).toBe(true);
  });

  it("returns true when user has the required scope", () => {
    mockStore({
      currentUser: { isSuperAdmin: false, email: "user@test.com" },
      currentProjectScopes: [Scope.READ_TEST_CASES, Scope.WRITE_TEST_CASES],
    });
    const result = useHasScope(Scope.READ_TEST_CASES);
    expect(result).toBe(true);
  });

  it("returns false when user lacks the required scope", () => {
    mockStore({
      currentUser: { isSuperAdmin: false, email: "user@test.com" },
      currentProjectScopes: [Scope.READ_TEST_CASES],
    });
    const result = useHasScope(Scope.WRITE_TEST_CASES);
    expect(result).toBe(false);
  });

  it("returns false when user has no scopes and is not super admin", () => {
    mockStore({
      currentUser: { isSuperAdmin: false, email: "user@test.com" },
      currentProjectScopes: [],
    });
    const result = useHasScope(Scope.DELETE_TEST_CASES);
    expect(result).toBe(false);
  });

  it("super admin bypasses scope check even with empty scopes", () => {
    mockStore({ currentUser: { isSuperAdmin: true, email: "admin@test.com" } });
    const result = useHasScope(Scope.DELETE_TEST_CASES);
    expect(result).toBe(true);
  });
});
