import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { competitionApiFetch } from "../../../../lib/api";
import { REFRESH_COOKIE, SESSION_COOKIE, type AuthSession } from "../../../../lib/auth";
import { safeRedirectPath } from "../../../../lib/auth-redirect";
import { beginSignIn, isInvitationToken, isScreen } from "../../../../lib/oidc";
import {
  OAUTH_COOKIE,
  oauthCookieOptions,
  oidcEnabled,
  sealOAuthTransaction,
} from "../../../../lib/session/core";
import { sessionSecret } from "../../../../lib/session/server";

/**
 * Sign-in through Authentik (D-053): `?next=/path` (where to land) and
 * `?screen=` (signin, signup, password, totp, webauthn, google: which Authentik
 * page to open), `?itoken=` (sign-up invitation, while sign-up is closed). Every
 * one comes back through /api/auth/callback, signed in.
 */
export async function GET(req: NextRequest) {
  if (!oidcEnabled()) {
    return NextResponse.redirect(new URL("/login", req.nextUrl.origin), 303);
  }
  const nextPath = safeRedirectPath(req.nextUrl.searchParams.get("next"));
  const screen = req.nextUrl.searchParams.get("screen");
  const itoken = req.nextUrl.searchParams.get("itoken");
  const { url, transaction } = await beginSignIn(
    nextPath,
    isScreen(screen) ? screen : "signin",
    {
      restarted: req.nextUrl.searchParams.get("restarted") === "1",
      invitation: isInvitationToken(itoken) ? itoken : undefined,
    },
  );
  const store = await cookies();
  store.set(
    OAUTH_COOKIE,
    await sealOAuthTransaction(transaction, sessionSecret()),
    oauthCookieOptions,
  );
  return new Response(null, {
    status: 303,
    headers: { location: url.toString(), "cache-control": "no-store" },
  });
}

async function establishSession(tokens: {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}) {
  const meRes = await competitionApiFetch(`/identity/v1/me`, {
    headers: { authorization: `Bearer ${tokens.accessToken}` },
  });
  if (!meRes.ok) {
    return NextResponse.json({ error: "Failed to load session" }, { status: 500 });
  }
  const session = (await meRes.json()) as AuthSession;

  const response = NextResponse.json(session);
  response.cookies.set(SESSION_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: tokens.expiresIn,
  });
  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}

/** The app's own accounts (local development without Authentik only). */
export async function POST(req: NextRequest) {
  if (oidcEnabled())
    return NextResponse.json({ error: "Sign in with Enigmic accounts" }, { status: 404 });
  const body = (await req.json()) as {
    email?: string;
    password?: string;
    googleIdToken?: string;
  };

  const path = body.googleIdToken ? "/identity/v1/login/google" : "/identity/v1/login";

  const payload = body.googleIdToken
    ? { idToken: body.googleIdToken, allowCreate: true }
    : { email: body.email, password: body.password };

  const res = await competitionApiFetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (!res.ok) {
    return new NextResponse(text, { status: res.status });
  }

  const tokens = JSON.parse(text) as {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };

  return establishSession(tokens);
}
