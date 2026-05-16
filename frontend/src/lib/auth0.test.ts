import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockAuth0Client = vi.hoisted(() => vi.fn().mockImplementation(function () { return {}; }));

vi.mock("@auth0/nextjs-auth0/server", () => ({
  Auth0Client: mockAuth0Client,
}));

describe("auth0", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH0_AUDIENCE", "https://test.api.auth0.com");
    vi.clearAllMocks();
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates Auth0Client instance", async () => {
    await import("./auth0");
    expect(mockAuth0Client).toHaveBeenCalled();
  });

  it("passes audience from AUTH0_AUDIENCE env to authorizationParameters", async () => {
    await import("./auth0");
    expect(mockAuth0Client).toHaveBeenCalledWith({
      authorizationParameters: {
        audience: "https://test.api.auth0.com",
      },
    });
  });
});