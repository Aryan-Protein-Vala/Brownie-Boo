"use client";

import { ActionButton } from "./action";
import { useState, type FormEvent, type ReactNode } from "react";
import { SketchField } from "./art";
import { request } from "./store";

type Result = { ok: boolean; message?: string };
function Status({ value }: { value: Result | null }) {
  return (
    <p className="form-status" role="status" data-ok={value?.ok ?? false}>
      {value?.message ?? ""}
    </p>
  );
}

function FormSubmitFields({ subject }: { subject: string }) {
  return (
    <>
      <input
        type="hidden"
        name="_subject"
        value={`Brownie Boo! — ${subject}`}
      />
      <input type="hidden" name="_template" value="table" />
    </>
  );
}

export function Waitlist({
  endpoint,
  variant,
  topic = "early access",
  compact = false,
}: {
  endpoint?: string;
  variant?: string;
  topic?: string;
  compact?: boolean;
}) {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const id = compact ? "club-email" : "waitlist-email";
  const isDrop = topic.startsWith("reservation interest:");
  const isRestock = topic.startsWith("restocks:");
  const button = isDrop
    ? "Register Interest"
    : isRestock
      ? "Get Restock Updates"
      : "Get First Bite";
  const subject = isDrop
    ? "First batch interest"
    : isRestock
      ? "Restock sign-up"
      : "Boo Club sign-up";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    const response = await request("waitlist", {
      email: new FormData(form).get("email"),
      variant,
      topic,
    });
    setResult(
      response.ok
        ? {
            ...response,
            message: "You’re on the list. Brownie gossip looks good on you.",
          }
        : response,
    );
    if (response.ok) form.reset();
    setBusy(false);
  }
  return (
    <form
      action={endpoint}
      method="post"
      onSubmit={endpoint ? undefined : submit}
      className={compact ? "club-form" : "customer-form"}
    >
      {endpoint && (
        <>
          <FormSubmitFields subject={subject} />
          <input type="hidden" name="topic" value={topic} />
          {variant && <input type="hidden" name="campaign" value={variant} />}
        </>
      )}
      <label htmlFor={id}>Email address</label>
      <div className="email-row">
        <SketchField>
          <input
            id={id}
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="crumbs@example.com"
            maxLength={254}
          />
        </SketchField>
        <ActionButton
          type="submit"
          className="action action-ink"
          disabled={busy}
        >
          {busy ? "Joining…" : button}
        </ActionButton>
      </div>
      <p className="form-fine">
        Drop and restock news. Zero midnight “you up?” texts.{" "}
        <a href="/privacy">Privacy</a>
      </p>
      {!endpoint && (
        <>
          <Status value={result} />
          <noscript>
            <p>Turn on JavaScript to join the local preview waitlist.</p>
          </noscript>
        </>
      )}
    </form>
  );
}

function CustomerForm({
  action,
  children,
  button,
}: {
  action: string;
  children: ReactNode;
  button: string;
}) {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setResult(null);
    const payload = Object.fromEntries(new FormData(form)) as Record<
      string,
      unknown
    >;
    const response = await request(action, payload);
    setResult(response);
    if (response.ok) form.reset();
    setBusy(false);
  }
  return (
    <form className="customer-form" method="post" onSubmit={submit}>
      {children}
      <ActionButton type="submit" className="action action-ink" disabled={busy}>
        {busy ? "Hang tight…" : button}
      </ActionButton>
      <Status value={result} />
    </form>
  );
}

export function Contact({ endpoint }: { endpoint?: string }) {
  const fields = (
    <>
      <label htmlFor="sender-name">Your name</label>
      <SketchField>
        <input
          id="sender-name"
          placeholder="Sam “Just One Bite” Patel"
          name="name"
          autoComplete="name"
          required
          maxLength={100}
        />
      </SketchField>
      <label htmlFor="sender-email">Email address</label>
      <SketchField>
        <input
          id="sender-email"
          placeholder="your.reply.to@example.com"
          type="email"
          name="email"
          autoComplete="email"
          required
          maxLength={254}
        />
      </SketchField>
      <label htmlFor="message">What’s on your mind?</label>
      <SketchField>
        <textarea
          id="message"
          placeholder="Dear Boo, I have a theory about corner pieces…"
          name="message"
          rows={5}
          required
          maxLength={2400}
        />
      </SketchField>
    </>
  );

  return endpoint ? (
    <form action={endpoint} method="post" className="customer-form">
      <FormSubmitFields subject="Contact message" />
      {fields}
      <ActionButton type="submit">Send it to Boo</ActionButton>
      <p className="form-fine">
        Leave an email so Boo can write back. <a href="/privacy">Privacy</a>
      </p>
    </form>
  ) : (
    <CustomerForm action="contact" button="Send it to Boo">
      {fields}
    </CustomerForm>
  );
}
