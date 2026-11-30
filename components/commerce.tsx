"use client";

import { useEffect, useId, useState, type FormEvent, type HTMLInputTypeAttribute } from "react";
import { findProduct } from "../lib/catalogue";
import type { AccountOrder, CheckoutIdentity, CheckoutOutcome, ShippingDetails, StoreOrder } from "../lib/commerce-types";
import { ActionButton } from "./action";
import { Arrow, SketchField } from "./art";
import { SiteLink } from "./shell";
import { changeBag, useCart } from "./store";

type Result<T> = { ok: boolean; data?: T; message?: string };
type Profile = { email: string; orders: AccountOrder[] };

async function commerce<T>(action: string, details: Record<string, unknown> = {}): Promise<Result<T>> {
  try {
    const response = await fetch(`/api/commerce/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(details),
    });
    return await response.json();
  } catch {
    return { ok: false, message: "The connection dropped a crumb. Please try again." };
  }
}

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => rupees.format(paise / 100);
const statuses: Record<string, string> = {
  preview: "Test order received",
  "awaiting-payment": "Waiting for payment confirmation",
  paid: "Payment confirmed",
  shipped: "On its way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  expired: "Payment link expired",
};

function Field({
  name,
  title,
  type = "text",
  autoComplete,
  maxLength,
  minLength,
  pattern,
  initial,
}: {
  name: string;
  title: string;
  type?: HTMLInputTypeAttribute;
  autoComplete: string;
  maxLength: number;
  minLength?: number;
  pattern?: string;
  initial?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{title}</label>
      <SketchField>
        <input
          id={id}
          name={name}
          type={type}
          autoComplete={autoComplete}
          required
          maxLength={maxLength}
          minLength={minLength}
          pattern={pattern}
          defaultValue={initial}
          inputMode={pattern ? "numeric" : undefined}
        />
      </SketchField>
    </div>
  );
}

function OrderCard({ order, shipping }: { order: StoreOrder; shipping?: ShippingDetails | null }) {
  return (
    <article className="order-result">
      <h3>Order {order.code}</h3>
      <p><strong>{statuses[order.status] ?? order.status}</strong></p>
      <ul>
        {order.lines.map((line) => (
          <li key={`${line.slug}-${line.grams}`}>
            {line.quantity} × {findProduct(line.slug)?.name ?? line.slug} · {line.grams} g
          </li>
        ))}
      </ul>
      {order.total > 0 && <p>Total {money(order.total)}</p>}
      {shipping && (
        <address className="order-shipping">
          <strong>Delivery details for this order</strong>
          <span>{shipping.name}</span>
          <span>{shipping.address}</span>
          <span>{shipping.city}, {shipping.state} {shipping.pin}</span>
          <span>{shipping.phone}</span>
        </address>
      )}
      {order.trackingUrl && <a className="text-link" href={order.trackingUrl} rel="noreferrer">Track with the carrier <Arrow /></a>}
    </article>
  );
}

export function GuestCheckout({ preview, prices, delivery, identity }: {
  preview: boolean;
  identity: CheckoutIdentity | null;
  prices: Record<string, number>;
  delivery: number;
}) {
  const items = useCart();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState<CheckoutOutcome>();
  const unavailable = !preview && items.some((line) => prices[`${line.slug}-${line.grams}`] === undefined);
  const subtotal = items.reduce((sum, line) => sum + (prices[`${line.slug}-${line.grams}`] ?? 0) * line.quantity, 0);
  const total = subtotal + delivery;

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const details = { ...fields, marketing: fields.marketing === "on", items, total };
    let key = crypto.randomUUID();
    let storageKey = "";
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(details));
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      storageKey = `boo-checkout:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
      key = sessionStorage.getItem(storageKey) ?? key;
      sessionStorage.setItem(storageKey, key);
    } catch {}
    const result = await commerce<CheckoutOutcome>("order", { ...details, key });
    if (result.data?.paymentUrl) {
      window.location.assign(result.data.paymentUrl);
      return;
    }
    if (result.data) {
      try { if (storageKey) sessionStorage.removeItem(storageKey); } catch {}
      setDone(result.data);
      changeBag(items.map((line) => ({ ...line, quantity: -line.quantity })));
    }
    setMessage(result.message ?? "");
    setBusy(false);
  }

  if (done) return (
    <div className="commerce-confirmation">
      <h2>{preview ? "Your test order is in." : "Your order is in."}</h2>
      <OrderCard order={done.order} />
      <SiteLink className="action action-ink" href={done.tracking}>Track this order <Arrow /></SiteLink>
      <SiteLink className="text-link" href={`/account#claim=${done.tracking.split("#")[1]}`}>Save to My Orders <Arrow /></SiteLink>
    </div>
  );
  if (!items.length) return (
    <div className="checkout-note">
      <h2>Your bag is just vibes right now.</h2>
      <SiteLink className="action action-ink" href="/shop">Meet the Boos <Arrow /></SiteLink>
    </div>
  );
  return (
    <div className="guest-checkout">
      <form className="customer-form checkout-details" onSubmit={placeOrder}>
        <h2>{identity ? "Checkout" : "Guest checkout"}</h2>
        <p>{preview ? "Use test contact and delivery details. This order won’t be charged or shipped." : "We’ll email your receipt and private tracking link here."}</p>
        {identity && <p className="form-fine">Signed in as {identity.email}. You can edit the details below for this delivery.</p>}
        <Field name="email" title="Email address" type="email" autoComplete="email" maxLength={254} initial={identity?.email} />
        <Field name="name" title="Full name" autoComplete="shipping name" maxLength={100} initial={identity?.shipping?.name} />
        <Field name="phone" title="Mobile number" type="tel" autoComplete="shipping tel" maxLength={20} initial={identity?.shipping?.phone} />
        <Field name="address" title="Street address and flat number" autoComplete="shipping street-address" maxLength={240} initial={identity?.shipping?.address} />
        <div className="checkout-address">
          <Field name="city" title="City" autoComplete="shipping address-level2" maxLength={80} initial={identity?.shipping?.city} />
          <Field name="state" title="State" autoComplete="shipping address-level1" maxLength={80} initial={identity?.shipping?.state} />
          <Field name="pin" title="PIN code" autoComplete="shipping postal-code" maxLength={6} pattern="[1-9][0-9]{5}" initial={identity?.shipping?.pin} />
        </div>
        <label className="checkout-optin">
          <input type="checkbox" name="marketing" />
          <span>Send me Boo Club emails about drops and restocks.</span>
        </label>
        <ActionButton type="submit" className="action action-ink" disabled={busy || unavailable}>
          {busy ? "One crumb of a second…" : preview ? "Place test order" : `Continue to payment · ${money(total)}`}
        </ActionButton>
        <p className="form-status" role="status">{unavailable ? "A size in your bag is unavailable for this batch." : message}</p>
        <p className="form-fine">Order details and Boo Club preferences are covered in our <a href="/privacy">privacy page</a>.</p>
      </form>
      <aside className="checkout-summary" aria-label="Order summary">
        <h2>What’s in the bag</h2>
        <ul>
          {items.map((item) => {
            const price = prices[`${item.slug}-${item.grams}`];
            return (
              <li key={`${item.slug}-${item.grams}`}>
                <span>{item.quantity} × {findProduct(item.slug)?.name} · {item.grams} g</span>
                {!preview && price !== undefined && <strong>{money(price * item.quantity)}</strong>}
              </li>
            );
          })}
        </ul>
        {!preview && !unavailable && <p>Delivery {money(delivery)}</p>}
        <strong>{preview ? "Preview total · No charge" : unavailable ? "Edit your bag to continue" : `Total ${money(total)}`}</strong>
        <SiteLink className="text-link" href="/cart">Edit bag <Arrow /></SiteLink>
      </aside>
    </div>
  );
}

export function CustomerOrders({ googleEnabled }: { googleEnabled: boolean }) {
  const [profile, setProfile] = useState<Profile | null>();
  const [claimToken, setClaimToken] = useState("");
  const [registering, setRegistering] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    function readHash() {
      const token = new URLSearchParams(window.location.hash.slice(1)).get("claim") ?? "";
      setClaimToken(/^[a-f0-9]{48}$/.test(token) ? token : "");
    }
    readHash();
    const url = new URL(window.location.href);
    const google = url.searchParams.get("google");
    if (google === "existing")
      setMessage("That email already has a Boo account. Sign in with your password.");
    if (google === "failed")
      setMessage("Google sign-in didn’t finish. Try again or use your password.");
    if (google) {
      url.searchParams.delete("google");
      window.history.replaceState(window.history.state, "", url);
    }
    window.addEventListener("hashchange", readHash);
    commerce<Profile | null>("profile").then((result) => {
      if (!active) return;
      setProfile(result.data ?? null);
      if (!result.ok) setMessage(result.message ?? "");
    });
    return () => {
      active = false;
      window.removeEventListener("hashchange", readHash);
    };
  }, []);

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const result = await commerce<Profile>(
      registering ? "register" : "sign-in",
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (result.data) setProfile(result.data);
    setMessage(result.message ?? "");
    setBusy(false);
  }

  async function saveOrder() {
    setBusy(true);
    const result = await commerce<Profile>("claim-order", { token: claimToken });
    if (result.data) {
      setProfile(result.data);
      window.history.replaceState(window.history.state, "", "/account");
      setClaimToken("");
    }
    setMessage(result.message ?? "");
    setBusy(false);
  }

  async function leave() {
    setBusy(true);
    const result = await commerce("sign-out");
    if (result.ok) {
      setProfile(null);
      setRegistering(false);
      setMessage("You’re signed out.");
    } else setMessage(result.message ?? "");
    setBusy(false);
  }

  return (
    <div className="commerce-account">
      {claimToken && (
        <div className="account-claim">
          {profile ? (
            <ActionButton className="action action-ink" type="button" disabled={busy} onClick={saveOrder}>Save this order to My Orders <Arrow /></ActionButton>
          ) : <p>Sign in or create an account using the email from checkout to save this order.</p>}
        </div>
      )}
      {profile ? (
        <>
          <div className="account-profile">
            <h2>My Orders</h2>
            <p>Signed in as {profile.email}</p>
            <ActionButton className="action action-ink" type="button" disabled={busy} onClick={leave}>Sign out</ActionButton>
          </div>
          {profile.orders.length ? (
            <div className="order-history">{profile.orders.map((order) => <OrderCard key={order.code} order={order} shipping={order.shipping} />)}</div>
          ) : <p>No orders saved yet. Ordered as a guest? Open your private tracking link to save it here.</p>}
        </>
      ) : profile === undefined ? <p role="status">Checking your sign-in…</p> : (
        <>
          <form className="account-google" method="post" action="/auth/google">
            <input type="hidden" name="claim" value={claimToken} />
            <ActionButton className="action action-pink" type="submit" disabled={!googleEnabled || busy}>
              Continue with Google
            </ActionButton>
            {!googleEnabled && <p className="form-fine">Google sign-in is coming soon.</p>}
          </form>
          <form className="customer-form checkout-details" method="post" onSubmit={authenticate}>
            <Field name="email" title="Email address" type="email" autoComplete="username" maxLength={254} />
            <Field key={String(registering)} name="password" title="Password" type="password" autoComplete={registering ? "new-password" : "current-password"} minLength={12} maxLength={128} />
            {registering && <p className="form-fine">Use at least 12 characters. Save it somewhere safe.</p>}
            <ActionButton type="submit" className="action action-ink" disabled={busy}>
              {busy ? "One crumb of a second…" : registering ? "Create my account" : "Sign in"}
            </ActionButton>
            <button type="button" className="text-link" disabled={busy} onClick={() => {
              setRegistering(!registering);
              setMessage("");
            }}>
              {registering ? "Already have an account? Sign in" : "New here? Create an account"} <Arrow />
            </button>
          </form>
        </>
      )}
      <p className="form-status" role="status">{message}</p>
      <SiteLink className="text-link" href="/track">Track a single order as a guest <Arrow /></SiteLink>
    </div>
  );
}

export function GuestTracking() {
  const [order, setOrder] = useState<StoreOrder>();
  const [claimToken, setClaimToken] = useState("");
  const [initialCode, setInitialCode] = useState<string>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setInitialCode(new URLSearchParams(window.location.search).get("ref") ?? "");
    const token = window.location.hash.slice(1);
    if (/^[a-f0-9]{48}$/.test(token)) {
      setBusy(true);
      commerce<StoreOrder>("track", { token }).then((result) => {
        if (!active) return;
        setOrder(result.data);
        if (result.data) setClaimToken(token);
        setMessage(result.message ?? "");
        setBusy(false);
      });
    }
    return () => { active = false; };
  }, []);

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setOrder(undefined);
    setClaimToken("");
    const result = await commerce<StoreOrder>("track", Object.fromEntries(new FormData(event.currentTarget)));
    setOrder(result.data);
    setMessage(result.message ?? "");
    setBusy(false);
  }

  return (
    <>
      <form className="customer-form checkout-details" onSubmit={lookup}>
        <Field name="email" title="Order email" type="email" autoComplete="email" maxLength={254} />
        <Field key={initialCode} name="code" title="Order reference" autoComplete="off" maxLength={24} initial={initialCode} />
        <ActionButton className="action action-ink" type="submit" disabled={busy}>{busy ? "Looking for Boo…" : "Find my order"}</ActionButton>
        <p className="form-status" role="status">{message}</p>
      </form>
      {order && <OrderCard order={order} />}
      {order && claimToken && (
        <SiteLink className="text-link" href={`/account#claim=${claimToken}`}>Save to My Orders <Arrow /></SiteLink>
      )}
    </>
  );
}
