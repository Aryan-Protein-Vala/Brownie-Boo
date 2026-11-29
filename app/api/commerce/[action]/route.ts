import { NextResponse, type NextRequest } from "next/server";
import { commerceEnabled, commerceOrigin, commercePreview } from "../../../../lib/commerce-config";
import {
  authenticateCustomer,
  claimOrder,
  commerceCookie,
  findOrder,
  makeOrder,
  orderHistory,
  rateLimit,
  receivePayment,
  sessionAge,
  signOut,
} from "../../../../lib/commerce";
import { asObject, PreviewError } from "../../../../lib/local-store";

export const runtime = "nodejs";

function response(data?: unknown, message?: string) {
  return NextResponse.json({ ok: true, data, message }, { headers: { "Cache-Control": "no-store" } });
}

function trusted(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || request.headers.get("sec-fetch-site") === "cross-site") return false;
  if (!commercePreview) return origin === commerceOrigin;
  const url = new URL(origin);
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.host === (request.headers.get("host") ?? request.nextUrl.host);
}

async function rawBody(request: NextRequest, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new PreviewError("Send the request again.");
  const decoder = new TextDecoder();
  let length = 0;
  let result = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return result + decoder.decode();
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new PreviewError("That request is too large.", 413);
    }
    result += decoder.decode(value, { stream: true });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  try {
    if (!commerceEnabled) throw new PreviewError("Accounts are temporarily unavailable.", 503);
    const { action } = await params;
    if (action === "webhook") {
      await receivePayment(await rawBody(request, 128_000), request.headers.get("x-razorpay-signature"));
      return response();
    }
    if (!trusted(request)) throw new PreviewError("Open this request from the Brownie Boo! storefront.", 403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
      throw new PreviewError("Send the details as JSON.", 415);
    const body = asObject(JSON.parse(await rawBody(request, 16_000)));
    const session = request.cookies.get(commerceCookie)?.value;
    const client = commercePreview ? "local" : request.headers.get("x-vercel-forwarded-for") ?? "unknown";
    if (action === "track" || action === "order" || action === "claim-order")
      await rateLimit(`${action}:${client}`, 30, 10);
    switch (action) {
      case "register":
      case "sign-in": {
        await rateLimit(`account:${client}`, 30, 10);
        const value = await authenticateCustomer(body, action === "register", session);
        const result = response(await orderHistory(value), action === "register" ? "You’re in. Welcome to Boo." : undefined);
        result.cookies.set(commerceCookie, value, {
          path: "/", httpOnly: true, sameSite: "lax", secure: !commercePreview, maxAge: sessionAge,
        });
        return result;
      }
      case "profile":
        return response(await orderHistory(session));
      case "claim-order":
        await claimOrder(body.token, session);
        return response(await orderHistory(session), "Saved to My Orders.");
      case "sign-out": {
        await signOut(session);
        const result = response();
        result.cookies.delete(commerceCookie);
        return result;
      }
      case "order":
        return response(await makeOrder(body, session));
      case "track":
        return response(await findOrder(body));
      default:
        throw new PreviewError("That service doesn’t exist.", 404);
    }
  } catch (error) {
    const status = error instanceof PreviewError ? error.status : error instanceof SyntaxError ? 400 : 500;
    const message = error instanceof PreviewError
      ? error.message
      : status === 400 ? "Send the details again." : "Well, crumbs. Try again in a minute.";
    if (status === 500) console.error("Brownie Boo commerce request failed.");
    return NextResponse.json({ ok: false, message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
