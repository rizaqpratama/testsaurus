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
    expect(mockAuth0Client).toHaveBeenCalledWith(
      expect.objectContaining({
        authorizationParameters: {
          audience: "https://test.api.auth0.com",
        },
      }),
    );
  });

  describe("onCallback", () => {
    async function loadOnCallback() {
      await import("./auth0");
      return mockAuth0Client.mock.calls[0][0].onCallback;
    }

    it("redirects callback errors to /auth/error with code and description", async () => {
      const onCallback = await loadOnCallback();
      const error = Object.assign(new Error("authorization error"), {
        code: "authorization_error",
        cause: {
          code: "access_denied",
          message: "Only Google accounts from approved company domains are allowed.",
        },
      });

      const res = await onCallback(error, { appBaseUrl: "https://app.example.com" }, null);
      const location = new URL(res.headers.get("location")!);

      expect(location.pathname).toBe("/auth/error");
      expect(location.searchParams.get("code")).toBe("access_denied");
      expect(location.searchParams.get("description")).toBe(
        "Only Google accounts from approved company domains are allowed.",
      );
    });

    it("falls back to the SDK error code when there is no OAuth cause", async () => {
      const onCallback = await loadOnCallback();
      const error = Object.assign(new Error("The state is invalid."), {
        code: "invalid_state",
      });

      const res = await onCallback(error, { appBaseUrl: "https://app.example.com" }, null);
      const location = new URL(res.headers.get("location")!);

      expect(location.pathname).toBe("/auth/error");
      expect(location.searchParams.get("code")).toBe("invalid_state");
    });

    it("uses APP_BASE_URL when the callback context has no base URL", async () => {
      vi.stubEnv("APP_BASE_URL", "https://fallback.example.com");
      const onCallback = await loadOnCallback();
      const error = Object.assign(new Error("The state is invalid."), { code: "invalid_state" });

      const res = await onCallback(error, {}, null);

      expect(new URL(res.headers.get("location")!).origin).toBe("https://fallback.example.com");
    });

    it("redirects to returnTo on success", async () => {
      const onCallback = await loadOnCallback();

      const res = await onCallback(
        null,
        { appBaseUrl: "https://app.example.com", returnTo: "/projects/1" },
        {},
      );

      expect(res.headers.get("location")).toBe("https://app.example.com/projects/1");
    });

    it("rejects off-origin returnTo values", async () => {
      const onCallback = await loadOnCallback();

      const res = await onCallback(
        null,
        { appBaseUrl: "https://app.example.com", returnTo: "//evil.example.com/steal" },
        {},
      );

      expect(res.headers.get("location")).toBe("https://app.example.com/");
    });
  });
});