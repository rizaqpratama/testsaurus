import { Auth0Client } from "@auth0/nextjs-auth0/server";
import type { OnCallbackContext } from "@auth0/nextjs-auth0/types";
import type { SdkError } from "@auth0/nextjs-auth0/errors";
import { NextResponse } from "next/server";

/** Only same-origin, non-protocol-relative paths may be used as a redirect target. */
function safeReturnTo(returnTo: string | undefined): string {
  if (!returnTo || !returnTo.startsWith("/") || returnTo.startsWith("//")) return "/";
  return returnTo;
}

/**
 * Auth0 surfaces callback failures (e.g. an Action denying non-approved Google
 * domains) as `?error=access_denied` on /auth/callback. The SDK's default is an
 * unstyled 500, and the failed transaction cookie sticks around, so send the
 * user to our own page where they can clear cookies and retry.
 */
export function callbackErrorRedirect(error: SdkError, appBaseUrl: string): NextResponse {
  const url = new URL("/auth/error", appBaseUrl);
  // `cause` carries the OAuth error from the authorization server; `code` is the SDK's own.
  const cause = (error as { cause?: { code?: string; message?: string } }).cause;
  url.searchParams.set("code", cause?.code ?? error.code);
  const description = cause?.message ?? error.message;
  if (description) url.searchParams.set("description", description);
  return NextResponse.redirect(url);
}

export const auth0 = new Auth0Client({
  authorizationParameters: {
    audience: process.env.AUTH0_AUDIENCE,
  },
  async onCallback(error: SdkError | null, ctx: OnCallbackContext) {
    const appBaseUrl = ctx.appBaseUrl ?? process.env.APP_BASE_URL ?? "http://localhost:3000";
    if (error) {
      return callbackErrorRedirect(error, appBaseUrl);
    }
    return NextResponse.redirect(new URL(safeReturnTo(ctx.returnTo), appBaseUrl));
  },
});
