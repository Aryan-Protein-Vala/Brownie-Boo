import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { checkoutOffer, commerceHosted, commerceOrigin, commercePreview, paidCheckoutEnabled } from "./commerce-config";
import { query, reserveOrder } from "./commerce-db";
import type { CheckoutIdentity, CheckoutOutcome, OrderLine, ShippingDetails, StoreOrder } from "./commerce-types";
import { asEmail, asObject, asText, PreviewError } from "./local-store";
import { findProduct, packs } from "./catalogue";

export const commerceCookie = "boo_orders_session";
export const sessionAge = 60 * 60 * 24 * 14;
const tokenPattern = /^[a-f0-9]{48}$/;
const orderPattern = /^BOO-[A-F0-9]{20}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(24).toString("hex");
const sessionHash = (value: string) => hash(`password-session:${value}`);

function derivePassword(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, digest) => {
      if (error) reject(error);
      else resolve(digest);
    });
  });
}

type OrderRow = {
  code: string;
  access_token: string;
  request_hash: string;
  email: string;
  delivery: string;
  lines: string;
  total: number;
  status: string;
  created_at: number | string;
  payment_link: string | null;
  payment_url: string | null;
  receipt_at: string | null;
  tracking_url: string | null;
};

function viewOrder(row: OrderRow): StoreOrder {
  return {
    code: row.code,
    status: row.status,
    createdAt: Number(row.created_at),
    total: row.total,
    lines: JSON.parse(row.lines) as OrderLine[],
    trackingUrl: row.tracking_url?.startsWith("https://") ? row.tracking_url : null,
  };
}

function trackingPath(row: OrderRow) {
  return `/track#${row.access_token}`;
}

export async function rateLimit(scope: string, limit: number, minutes: number) {
  const now = Date.now();
  const interval = minutes * 60_000;
  const expiry = (Math.floor(now / interval) + 1) * interval;
  await query("DELETE FROM boo_commerce_limits WHERE expires_at <= ?", [now]);
  const [result] = await query<{ hits: number }>(`
    INSERT INTO boo_commerce_limits (scope, hits, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(scope) DO UPDATE SET hits = boo_commerce_limits.hits + 1
    RETURNING hits`, [hash(`${scope}:${expiry}`), expiry]);
  if (result.hits > limit)
    throw new PreviewError("Give us a minute before trying again.", 429);
}

async function sendMail(to: string, subject: string, text: string, key: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.BOO_RESEND_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify({ from: process.env.BOO_ORDER_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw new PreviewError("Email delivery is busy. Please try again.", 503);
}

export async function authenticateCustomer(body: Record<string, unknown>, create: boolean, existing?: string) {
  const email = asEmail(body.email);
  const password = body.password;
  if (typeof password !== "string" || password.length < 12 || password.length > 128)
    throw new PreviewError("Use a password with 12 to 128 characters.");
  await rateLimit(`password:${email}`, 10, 15);
  if (create) {
    const salt = randomBytes(16).toString("hex");
    const digest = await derivePassword(password, salt);
    const [customer] = await query(
      "INSERT INTO boo_customers (email, password_hash) VALUES (?, ?) ON CONFLICT (email) DO NOTHING RETURNING email",
      [email, `${salt}:${digest.toString("hex")}`],
    );
    if (!customer) throw new PreviewError("There’s already an account for this email. Try signing in.", 409);
  } else {
    const [customer] = await query<{ password_hash: string }>("SELECT password_hash FROM boo_customers WHERE email = ?", [email]);
    const stored = customer?.password_hash.match(/^([a-f0-9]{32}):([a-f0-9]{128})$/);
    const [, salt, expected] = stored ?? ["", "0".repeat(32), "0".repeat(128)];
    const digest = await derivePassword(password, salt);
    if (!timingSafeEqual(Buffer.from(expected, "hex"), digest) || !stored)
      throw new PreviewError("That email and password didn’t match.", 401);
  }
  return startCustomerSession(email, existing);
}

export async function authenticateGoogleCustomer(value: string, subject: string, existing?: string) {
  const email = asEmail(value);
  // Keep the Google identity separate from unverified password registrations.
  const [customer] = await query(`
    INSERT INTO boo_customers (email, password_hash) VALUES (?, ?)
    ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash
    WHERE boo_customers.password_hash = excluded.password_hash
    RETURNING email`, [email, `google:${hash(subject)}`]);
  return customer ? startCustomerSession(email, existing) : null;
}

async function startCustomerSession(email: string, existing?: string) {
  const now = Date.now();
  await query("DELETE FROM boo_customer_sessions WHERE expires_at <= ?", [now]);
  const session = token();
  await query("INSERT INTO boo_customer_sessions VALUES (?, ?, ?)", [sessionHash(session), email, now + sessionAge * 1000]);
  await signOut(existing);
  return session;
}

export async function signOut(session?: string) {
  if (session && tokenPattern.test(session))
    await query("DELETE FROM boo_customer_sessions WHERE hash = ?", [sessionHash(session)]);
}

async function accountEmail(session?: string) {
  if (!session || !tokenPattern.test(session)) return null;
  const [profile] = await query<{ email: string }>(
    "SELECT s.email FROM boo_customer_sessions s JOIN boo_customers c ON s.email = c.email WHERE s.hash = ? AND s.expires_at > ?",
    [sessionHash(session), Date.now()],
  );
  return profile?.email ?? null;
}

function readShipping(row: { delivery: string }): ShippingDetails | null {
  // Earlier preview orders used an empty delivery object.
  const shipping = JSON.parse(row.delivery) as Partial<ShippingDetails>;
  const { name, address, city, state, pin, phone } = shipping;
  return name && address && city && state && pin && phone ? { name, address, city, state, pin, phone } : null;
}

const completedOrders = `FROM boo_orders o JOIN boo_order_claims c ON o.code = c.code
  WHERE c.email = ? AND o.status NOT IN ('awaiting-payment', 'expired', 'cancelled') ORDER BY o.created_at DESC`;

export async function orderHistory(session?: string) {
  const email = await accountEmail(session);
  if (!email) return null;
  const orders = await query<OrderRow>(`SELECT o.* ${completedOrders}`, [email]);
  return {
    email,
    orders: orders.map((order) => ({ ...viewOrder(order), shipping: readShipping(order) })),
  };
}

export async function checkoutIdentity(session?: string): Promise<CheckoutIdentity | null> {
  const email = await accountEmail(session);
  if (!email) return null;
  const [recent] = await query<{ delivery: string }>(`SELECT o.delivery ${completedOrders} LIMIT 1`, [email]);
  return { email, shipping: recent ? readShipping(recent) : null };
}

export async function claimOrder(value: unknown, session?: string) {
  const email = await accountEmail(session);
  if (!email) throw new PreviewError("Sign in to save your order.", 401);
  if (typeof value !== "string" || !tokenPattern.test(value))
    throw new PreviewError("Open the private tracking link from your order confirmation.");
  const [order] = await query<{ code: string }>(
    "SELECT code FROM boo_orders WHERE access_token = ? AND email = ?", [value, email],
  );
  if (!order) throw new PreviewError("We couldn’t match that link to your account email. Use the email from checkout.", 404);
  await query("INSERT INTO boo_order_claims (code, email) VALUES (?, ?) ON CONFLICT (code) DO NOTHING", [order.code, email]);
}

export async function findOrder(body: Record<string, unknown>) {
  const access = asText(body.token, 48);
  const code = asText(body.code, 24).toUpperCase();
  let order: OrderRow | undefined;
  if (tokenPattern.test(access)) {
    [order] = await query<OrderRow>("SELECT * FROM boo_orders WHERE access_token = ?", [access]);
  } else if (orderPattern.test(code)) {
    const email = asEmail(body.email);
    [order] = await query<OrderRow>("SELECT * FROM boo_orders WHERE code = ? AND email = ?", [code, email]);
  }
  if (!order) throw new PreviewError("We couldn’t find that order. Check the reference and email from your confirmation.", 404);
  return viewOrder(order);
}

function deliveryDetails(body: Record<string, unknown>): ShippingDetails {
  const name = asText(body.name, 100);
  const address = asText(body.address, 240);
  const city = asText(body.city, 80);
  const state = asText(body.state, 80);
  const pin = asText(body.pin, 6);
  const phone = asText(body.phone, 20).replace(/[\s()-]/g, "");
  if (!name || !address || !city || !state || !/^[1-9]\d{5}$/.test(pin) || !/^(?:\+91)?[6-9]\d{9}$/.test(phone))
    throw new PreviewError("Enter your delivery address, six-digit PIN code and Indian mobile number.");
  if (!commercePreview && !checkoutOffer?.pincodes.includes(pin))
    throw new PreviewError("That PIN code is outside the current delivery area.");
  return { name, address, city, state, pin, phone };
}

function orderLines(items: unknown) {
  if (!Array.isArray(items) || !items.length || items.length > 9)
    throw new PreviewError("Add a brownie to your bag first.");
  const seen = new Set<string>();
  return items.map((value) => {
    const item = asObject(value);
    const slug = asText(item.slug, 40);
    const grams = item.grams;
    const quantity = item.quantity;
    const sku = `${slug}-${grams}`;
    if (
      !findProduct(slug) || typeof grams !== "number" ||
      !packs.some((pack) => pack.grams === grams) || seen.has(sku) ||
      typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100
    ) throw new PreviewError("A brownie in your bag has an invalid size or quantity.");
    seen.add(sku);
    const price = commercePreview ? 0 : checkoutOffer?.items[sku]?.price;
    if (price === undefined)
      throw new PreviewError("A brownie in your bag is unavailable for this batch.", 409);
    return { slug, grams, quantity, price };
  });
}

type PaymentLink = { id: string; reference_id: string; short_url: string; amount: number; currency: string };

async function paymentApi(path: string, body?: Record<string, unknown>) {
  const keys = Buffer.from(`${process.env.BOO_RAZORPAY_KEY}:${process.env.BOO_RAZORPAY_SECRET}`).toString("base64");
  return fetch(`https://api.razorpay.com/v1/payment_links${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Basic ${keys}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
}

async function openPayment(row: OrderRow) {
  if (row.payment_url) return row.payment_url;
  const expiry = Math.floor(Number(row.created_at) / 1000) + 45 * 60;
  const findPrevious = async () => {
    const list = await paymentApi(`?reference_id=${row.code}&count=10`);
    if (!list.ok) return undefined;
    const { payment_links: records } = (await list.json()) as { payment_links?: PaymentLink[] };
    return records?.find((link) => link.reference_id === row.code);
  };
  let payment: PaymentLink | undefined;
  try {
    const response = await paymentApi("", {
      amount: row.total,
      currency: "INR",
      reference_id: row.code,
      description: `Brownie Boo! order ${row.code}`,
      accept_partial: false,
      expire_by: expiry,
      notify: { sms: false, email: false },
      callback_url: `${commerceOrigin}/track?ref=${row.code}`,
      callback_method: "get",
    });
    payment = response.ok ? await response.json() : await findPrevious();
  } catch {
    payment = await findPrevious();
  }
  if (
    !payment || payment.reference_id !== row.code || payment.amount !== row.total ||
    payment.currency !== "INR" || !/^plink_[A-Za-z0-9]+$/.test(payment.id) ||
    !/^https:\/\/(?:rzp\.io|razorpay\.com|pages\.razorpay\.com)\//.test(payment.short_url)
  ) throw new PreviewError("The payment page isn’t available yet. Try again from this checkout.", 503);
  await query("UPDATE boo_orders SET payment_link = ?, payment_url = ? WHERE code = ?", [payment.id, payment.short_url, row.code]);
  return payment.short_url;
}

export async function makeOrder(body: Record<string, unknown>, session?: string): Promise<CheckoutOutcome> {
  if (!commercePreview && !paidCheckoutEnabled)
    throw new PreviewError("Paid ordering opens with the first batch.", 403);
  const email = asEmail(body.email);
  const customerEmail = await accountEmail(session);
  const key = asText(body.key, 36);
  if (!/^[a-f0-9-]{36}$/.test(key)) throw new PreviewError("Reload checkout and try again.");
  const lines = orderLines(body.items);
  const delivery = deliveryDetails(body);
  const batch = commercePreview ? "preview" : checkoutOffer!.batch;
  const total = lines.reduce((sum, item) => sum + item.price * item.quantity, 0) + (commercePreview ? 0 : checkoutOffer!.delivery);
  if (body.total !== total)
    throw new PreviewError("Your total changed. Reload checkout to see the latest prices.", 409);
  const optIn = body.marketing === true ? 1 : 0;
  const requestHash = hash(JSON.stringify({ email, lines, delivery, optIn, total }));
  const order = await reserveOrder(batch, async (run) => {
    const [existing] = await run<OrderRow>("SELECT * FROM boo_orders WHERE checkout_key = ?", [key]);
    if (existing) {
      if (existing.request_hash !== requestHash)
        throw new PreviewError("Your checkout details changed. Start a fresh checkout.", 409);
      return existing;
    }
    if (!commercePreview) {
      const allocated = await run<{ lines: string }>(
        "SELECT lines FROM boo_orders WHERE batch = ? AND status NOT IN ('cancelled', 'expired')",
        [batch],
      );
      const quantities = new Map<string, number>();
      for (const order of allocated) {
        for (const line of JSON.parse(order.lines) as OrderLine[]) {
          const sku = `${line.slug}-${line.grams}`;
          quantities.set(sku, (quantities.get(sku) ?? 0) + line.quantity);
        }
      }
      for (const line of lines) {
        const sku = `${line.slug}-${line.grams}`;
        if ((quantities.get(sku) ?? 0) + line.quantity > checkoutOffer!.items[sku].stock)
          throw new PreviewError("That size is sold out for this batch. Edit your bag and try again.", 409);
      }
    }
    const [created] = await run<OrderRow>(`INSERT INTO boo_orders
      (code, checkout_key, request_hash, access_token, batch, email, delivery, lines, marketing_opt_in, total, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(checkout_key) DO NOTHING RETURNING *`,
      [`BOO-${randomBytes(10).toString("hex").toUpperCase()}`, key, requestHash, token(), batch, email,
        JSON.stringify(delivery), JSON.stringify(lines), optIn, total, commercePreview ? "preview" : "awaiting-payment", Date.now()]);
    if (created) {
      if (customerEmail === email)
        await run("INSERT INTO boo_order_claims (code, email) VALUES (?, ?)", [created.code, email]);
      return created;
    }
    const [concurrent] = await run<OrderRow>("SELECT * FROM boo_orders WHERE checkout_key = ?", [key]);
    if (!concurrent || concurrent.request_hash !== requestHash)
      throw new PreviewError("Your checkout details changed. Start a fresh checkout.", 409);
    return concurrent;
  });
  if (order.status === "expired" || order.status === "cancelled")
    throw new PreviewError("That payment link has expired. Reload checkout to get a fresh link.", 409);
  const paymentUrl = order.status === "awaiting-payment" ? await openPayment(order) : undefined;
  return { order: viewOrder(order), tracking: trackingPath(order), paymentUrl };
}

type PaymentEvent = {
  event?: string;
  payload?: { payment_link?: { entity?: PaymentLink & { status: string; amount_paid: number } } };
};

export async function receivePayment(raw: string, signature: string | null) {
  const secret = process.env.BOO_RAZORPAY_WEBHOOK_SECRET;
  if (!commerceHosted || !secret || !signature || !/^[a-f0-9]{64}$/i.test(signature))
    throw new PreviewError("Invalid payment signature.", 401);
  const digest = createHmac("sha256", secret).update(raw).digest();
  if (!timingSafeEqual(Buffer.from(signature, "hex"), digest))
    throw new PreviewError("Invalid payment signature.", 401);
  const payload = JSON.parse(raw) as PaymentEvent;
  const link = payload.payload?.payment_link?.entity;
  if (!link || !orderPattern.test(link.reference_id) || !/^plink_[A-Za-z0-9]+$/.test(link.id)) return;
  const [row] = await query<OrderRow>("SELECT * FROM boo_orders WHERE code = ?", [link.reference_id]);
  if (!row || row.total !== link.amount || link.currency !== "INR" || (row.payment_link && row.payment_link !== link.id)) return;
  if (
    (payload.event === "payment_link.expired" || payload.event === "payment_link.cancelled") &&
    (link.status === "expired" || link.status === "cancelled")
  ) {
    await query("UPDATE boo_orders SET status = ? WHERE code = ? AND status = 'awaiting-payment'", [link.status, row.code]);
    return;
  }
  if (payload.event !== "payment_link.paid" || link.status !== "paid" || link.amount_paid !== row.total)
    return;
  const [settled] = await query<OrderRow>(`UPDATE boo_orders
    SET status = CASE WHEN status = 'awaiting-payment' THEN 'paid' ELSE status END, payment_link = ?
    WHERE code = ? AND (payment_link = ? OR payment_link IS NULL)
      AND status IN ('awaiting-payment', 'paid', 'shipped', 'delivered')
    RETURNING *`, [link.id, row.code, link.id]);
  if (!settled || settled.receipt_at || !process.env.BOO_RESEND_KEY || !process.env.BOO_ORDER_FROM) return;
  const receipt = viewOrder(settled);
  const delivery = receipt.total - receipt.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const format = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
  const lines = receipt.lines.map((line) =>
    `${line.quantity} × ${findProduct(line.slug)?.name ?? line.slug} · ${line.grams} g — ${format(line.price * line.quantity)}`,
  );
  await sendMail(
    settled.email,
    `Brownie Boo! confirmed your order ${receipt.code}`,
    [
      `Payment received for ${receipt.code}.`,
      ...lines,
      `Delivery: ${format(delivery)}`,
      `Total: ${format(receipt.total)}`,
      "",
      "Track this order without logging in:",
      `${commerceOrigin}${trackingPath(settled)}`,
      "",
      "Keep this private link somewhere safe.",
    ].join("\n"),
    `boo-receipt/${receipt.code}`,
  );
  await query("UPDATE boo_orders SET receipt_at = ? WHERE code = ?", [Date.now(), row.code]);
}
