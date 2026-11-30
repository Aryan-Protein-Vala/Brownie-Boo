import { findProduct, packs } from "./catalogue";
import { hasLocalServices } from "./preview-mode";

export type Offer = {
  batch: string;
  delivery: number;
  pincodes: string[];
  items: Record<string, { price: number; stock: number }>;
};

function loadOffer(): Offer | null {
  try {
    const offer = JSON.parse(process.env.BOO_COMMERCE_OFFER ?? "null") as Offer | null;
    if (
      !offer ||
      !/^[a-z0-9-]{1,48}$/.test(offer.batch) ||
      !Number.isSafeInteger(offer.delivery) || offer.delivery < 0 ||
      !Array.isArray(offer.pincodes) || !offer.pincodes.length ||
      offer.pincodes.some((pin) => typeof pin !== "string" || !/^[1-9]\d{5}$/.test(pin)) ||
      !offer.items || !Object.keys(offer.items).length
    ) return null;
    for (const [sku, item] of Object.entries(offer.items)) {
      const [, slug, grams] = sku.match(/^(.+)-(\d+)$/) ?? [];
      if (
        !slug || !findProduct(slug) || !packs.some((pack) => pack.grams === Number(grams)) ||
        !item || !Number.isSafeInteger(item.price) || item.price < 100 || item.price > 1_000_000 ||
        !Number.isSafeInteger(item.stock) || item.stock < 0
      ) return null;
    }
    return offer;
  } catch {
    return null;
  }
}

function publicOrigin() {
  try {
    const url = new URL(process.env.BOO_PUBLIC_SITE_URL ?? "");
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

export const commerceOrigin = publicOrigin();
export const checkoutOffer = loadOffer();
export const commerceHosted = Boolean(
  commerceOrigin &&
  process.env.BOO_COMMERCE_DATABASE_URL,
);
export const commercePreview = hasLocalServices && !commerceHosted;
export const commerceEnabled = commercePreview || commerceHosted;
export const googleOAuthEnabled = Boolean(
  commerceHosted && process.env.BOO_SUPABASE_URL && process.env.BOO_SUPABASE_PUBLISHABLE_KEY,
);
export const paidCheckoutEnabled = Boolean(
  commerceHosted &&
  checkoutOffer &&
  process.env.BOO_RESEND_KEY &&
  process.env.BOO_ORDER_FROM &&
  process.env.BOO_PAID_ORDERS === "1" &&
  process.env.BOO_RAZORPAY_KEY &&
  process.env.BOO_RAZORPAY_SECRET &&
  process.env.BOO_RAZORPAY_WEBHOOK_SECRET,
);
