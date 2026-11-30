import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { authenticateGoogleCustomer, commerceCookie, sessionAge } from "../../../lib/commerce";
import { commerceOrigin, googleOAuthEnabled } from "../../../lib/commerce-config";

export const runtime = "nodejs";

const flowCookie = "__Host-boo-google-flow";
const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;
const claimPattern = /^[a-f0-9]{48}$/;

function client(storage: Map<string, string>) {
  return createClient(process.env.BOO_SUPABASE_URL!, process.env.BOO_SUPABASE_PUBLISHABLE_KEY!, {
    auth: {
      flowType: "pkce",
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => { storage.set(key, value); },
        removeItem: (key) => { storage.delete(key); },
      },
    },
  });
}

function redirect(url: URL | string) {
  return NextResponse.redirect(url, {
    status: 303,
    headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

function finish(origin: string, result?: "failed" | "existing", claim?: string) {
  const url = new URL("/account", origin);
  if (result) url.searchParams.set("google", result);
  if (claim && claimPattern.test(claim)) url.hash = `claim=${claim}`;
  const response = redirect(url);
  response.cookies.set(flowCookie, "", { ...cookieOptions, maxAge: 0 });
  return response;
}

export async function POST(request: NextRequest) {
  if (!googleOAuthEnabled || !commerceOrigin) return new NextResponse(null, { status: 404 });
  if (request.headers.get("origin") !== commerceOrigin) return new NextResponse(null, { status: 403 });
  const values = new Map<string, string>();
  let claim: string | undefined;
  try {
    const form = new URLSearchParams(await request.text());
    const input = form.get("claim");
    if (input && claimPattern.test(input)) claim = input;
    const supabase = client(values);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: new URL("/auth/google", commerceOrigin).href,
        skipBrowserRedirect: true,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error || !data.url || new URL(data.url).origin !== new URL(process.env.BOO_SUPABASE_URL!).origin)
      return finish(commerceOrigin, "failed", claim);

    const response = redirect(data.url);
    response.cookies.set(flowCookie, JSON.stringify({ values: [...values], claim }), { ...cookieOptions, maxAge: 600 });
    return response;
  } catch {
    return finish(commerceOrigin, "failed", claim);
  }
}

export async function GET(request: NextRequest) {
  if (!googleOAuthEnabled || !commerceOrigin) return new NextResponse(null, { status: 404 });
  let claim: string | undefined;
  try {
    const cookie = request.cookies.get(flowCookie)?.value;
    if (!cookie) return finish(commerceOrigin, "failed");
    const flow = JSON.parse(cookie) as { values: [string, string][]; claim?: string };
    claim = typeof flow.claim === "string" ? flow.claim : undefined;
    const code = request.nextUrl.searchParams.get("code");
    if (!code || code.length > 256) return finish(commerceOrigin, "failed", claim);
    const supabase = client(new Map(flow.values));
    const flowId = request.nextUrl.searchParams.get("sb_flow_id");
    const { data, error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (error || !data.session) return finish(commerceOrigin, "failed", claim);
    const { data: verified, error: verificationError } = await supabase.auth.getUser(data.session.access_token);
    const google = verified.user?.identities?.find(({ provider }) => provider === "google");
    const identity = google?.identity_data;
    if (verificationError || identity?.email_verified !== true ||
        typeof identity.email !== "string" || typeof identity.sub !== "string" || !identity.sub)
      return finish(commerceOrigin, "failed", claim);

    const session = await authenticateGoogleCustomer(identity.email, identity.sub, request.cookies.get(commerceCookie)?.value);
    if (!session) return finish(commerceOrigin, "existing", claim);
    const response = finish(commerceOrigin, undefined, claim);
    response.cookies.set(commerceCookie, session, { ...cookieOptions, maxAge: sessionAge });
    return response;
  } catch {
    return finish(commerceOrigin, "failed", claim);
  }
}
