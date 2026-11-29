import type { Metadata } from "next";
import { GuestCheckout } from "../../components/commerce";
import { Checkout } from "../../components/shop";
import { checkoutOffer, commercePreview, paidCheckoutEnabled } from "../../lib/commerce-config";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  const available = commercePreview || paidCheckoutEnabled;
  return (
    <section className="info-page tint-lilac">
      <div className="info-intro">
        <p className="tag">Checkout</p>
        <h1>
          {available ? <>One bite <em>closer.</em></> : <>We’re still<br /><em>preheating.</em></>}
        </h1>
      </div>
      {available ? (
        <GuestCheckout
          preview={commercePreview}
          prices={Object.fromEntries(Object.entries(commercePreview ? {} : (checkoutOffer?.items ?? {})).map(([sku, item]) => [sku, item.price]))}
          delivery={commercePreview ? 0 : checkoutOffer?.delivery ?? 0}
        />
      ) : <Checkout />}
    </section>
  );
}
