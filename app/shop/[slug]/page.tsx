import { paidCheckoutEnabled } from "../../../lib/commerce-config";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Drips, FamilySeam } from "../../../components/art";
import { Waitlist } from "../../../components/forms";
import { NutritionSummary } from "../../../components/nutrition";
import { ProductControls } from "../../../components/shop";
import { SiteLink } from "../../../components/shell";
import { art, findProduct, packs, products, recipeTarget } from "../../../lib/catalogue";
import { publicMetadata } from "../../../lib/search";
import { formSubmitEndpoint, hasCustomerForms } from "../../../lib/formsubmit";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ size?: string }>;
};
export function generateStaticParams() {
  return products.map(({ slug }) => ({ slug }));
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = findProduct((await params).slug);
  if (!product) return { title: "Brownie" };
  return publicMetadata({
    path: `/shop/${product.slug}`,
    title: `${product.name} · Chocolate Protein Brownie`,
    description: `Meet ${product.name}, a fudgy chocolate brownie with an estimated ${product.nutrition.protein} g protein and ${product.nutrition.kcal} kcal per ${recipeTarget.grams} g. Contains ${product.allergens.toLowerCase()}.`,
    image: art(product.wrapper),
  });
}

export default async function ProductPage({ params, searchParams }: Props) {
  const product = findProduct((await params).slug);
  if (!product) notFound();
  const { size } = await searchParams;
  const initialGrams =
    packs.find(({ grams }) => String(grams) === size)?.grams ?? recipeTarget.portionGrams;
  return (
    <article className={`product-page tint-${product.theme}`}>
      <div className="product-top">
        <figure className="product-hero">
          <img
            src={art(product.wrapper)}
            alt={`${product.name} brownie and packaging concept`}
            width="960"
            height="640"
            fetchPriority="high"
          />
          <FamilySeam className="product-photo-side" />
          <Drips className="section-drip product-photo-bottom" />
          <figcaption>Wrapper sneak peek • packaging concept</figcaption>
        </figure>
        <div className="product-intro">
          <SiteLink href="/shop" className="tag product-back">
            Back to all Boos
          </SiteLink>
          <h1>
            {product.split[0]}
            <br />
            <em>{product.split[1]}</em>
          </h1>
          <p>{product.description}</p>
          <ProductControls
            key={initialGrams}
            product={product}
            initialGrams={initialGrams}
            orderingOpen={paidCheckoutEnabled}
          />
        </div>
      </div>
      <section className="product-detail">
        <Drips className="section-drip product-edge" />
        <figure className="torn-photo">
          <img
            src={art(product.cut)}
            alt="Close-up of the brownie crumb in the packaging concept"
            width="640"
            height="430"
            loading="lazy"
          />
        </figure>
        <div>
          <h2>
            Protein
            <br />
            <em>with receipts.</em>
          </h2>
          <NutritionSummary product={product} />
          <dl>
            <dt>Protein sources</dt>
            <dd>{product.ingredients}</dd>
            <dt>Contains</dt>
            <dd>{product.allergens}</dd>
          </dl>
          <p>
            Fudgy on purpose. These are development estimates. Finished-product
            nutrition, full ingredients and cross-contact information will be
            available before release.
          </p>
          <SiteLink className="text-link" href="/ingredients">
            Ingredients & Nutrition
          </SiteLink>
          {hasCustomerForms && (
            <details className="restock">
              <summary>Want a text back? Get restock updates</summary>
              <Waitlist
                endpoint={formSubmitEndpoint}
                topic={`restocks: ${product.slug}`}
              />
            </details>
          )}
        </div>
      </section>
    </article>
  );
}
