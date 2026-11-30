import { headers } from "next/headers";
import { JsonLd } from "../components/json-ld";
import { Arrow, BiteEdge, Drips, DropMeltMask } from "../components/art";
import { CommunityReels } from "../components/community-reels";
import { ExpressiveBoo } from "../components/expressive-boo";
import { Waitlist } from "../components/forms";
import { Family, Hero, Texture } from "../components/home-motion";
import { HomeFilm } from "../components/home-film";
import { BrownieRun } from "../components/brownie-run";
import { SiteLink } from "../components/shell";
import { art, recipeTargetDescription, variants } from "../lib/catalogue";
import { hasLocalServices } from "../lib/preview-mode";
import { formSubmitEndpoint, hasCustomerForms } from "../lib/formsubmit";
import { organization, publicMetadata, publicOrigin } from "../lib/search";
import "./home-film.css";

export const metadata = publicMetadata({
  path: "/",
  title: "Chocolate Protein Brownies",
  description: `Brownie Boo! is an Indian protein brand that started with a fudgy chocolate brownie. ${recipeTargetDescription} Meet the three Boos.`,
  image: "/art/the-break.webp",
});

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ hero?: string }>;
}) {
  const query = await searchParams;
  const requestHeaders = await headers();
  const forced = variants.find(
    ({ id }) =>
      id === (typeof query.hero === "string" ? query.hero.toUpperCase() : ""),
  );
  const variant =
    forced ??
    variants.find(({ id }) => id === requestHeaders.get("x-boo-hero")) ??
    variants[4];

  return (
    <HomeFilm>
      {organization && publicOrigin && (
        <JsonLd data={{
          "@context": "https://schema.org",
          "@graph": [
            organization,
            {
              "@type": "WebSite",
              "@id": `${publicOrigin}/#website`,
              name: "Brownie Boo!",
              url: publicOrigin,
              inLanguage: "en-IN",
              publisher: { "@id": organization["@id"] },
            },
          ],
        }} />
      )}
      <Hero
        key={variant.id}
        initial={variant}
        preview={Boolean(forced) || !hasLocalServices}
      />
      <Family />
      <div className="film-bite">
        <div className="film-bite-stage">
          <Texture />
          <section
            className="community-reels"
            id="boo-reels"
            aria-labelledby="boo-reels-title"
          >
            <Drips />
            <BiteEdge />
            <div className="reel-copy">
              <p className="tag">Boo on your feed</p>
              <h2 id="boo-reels-title">
                <span className="film-line">
                  <span data-enter="up">Show us</span>
                </span>
                <span className="film-line">
                  <em data-enter="down">the double take.</em>
                </span>
              </h2>
              <p>
                Film the face you make when you read the protein target. Tag
                Brownie Boo! on Instagram Reels or X and you might end up here.
              </p>
            </div>
            <CommunityReels />
          </section>
        </div>
      </div>
      <div className="film-box">
        <section className="box-feature">
          <Drips className="section-drip box-edge" />
          <div className="box-words">
            <h2>
              <span className="film-line">
                <span data-enter="down">Pack the protein.</span>
              </span>
              <span className="film-line">
                <em data-enter="up">Bring the drama.</em>
              </span>
            </h2>
            <p>
              Three slots. Three protein blends to pick from. For once,
              everyone in the group project did the work.
            </p>
            <SiteLink className="action action-ink" href="/build-a-box">
              Build Your Boo Box
            </SiteLink>
          </div>
          <figure className="box-visual">
            <img
              src={art("drop-1120")}
              alt="Concept wrappers in pink, purple and dark chocolate arranged together"
              width="1120"
              height="747"
              loading="lazy"
            />
            <span
              className="wrapper-fold wrapper-fold-top"
              aria-hidden="true"
            />
            <span
              className="wrapper-fold wrapper-fold-bottom"
              aria-hidden="true"
            />
          </figure>
        </section>
      </div>
      <div className="film-finale">
        <DropMeltMask />
        <div className="film-finale-stage">
          <section className="story-feature">
            <Drips className="section-drip story-edge" />
            <figure className="story-print">
              <img
                src={art("ritual-960")}
                alt="Hands breaking a chocolate brownie"
                width="960"
                height="640"
                loading="lazy"
              />
            </figure>
            <p className="tag">Our Story</p>
            <h2>
              <span className="film-line">
                  <span data-enter="down">We had</span>
              </span>
              <span className="film-line">
                  <span data-enter="up">a protein problem.</span>
              </span>
              <span className="film-line">
                  <em data-enter="down">It needed chocolate.</em>
              </span>
            </h2>
            <div className="story-bottom">
              <p>
                We wanted our protein in the fudgy corner piece. Three blends
                later, there’s chocolate on the spreadsheet. Fudgy on purpose.
              </p>
              <SiteLink className="text-link" href="/our-story">
                Read our story <Arrow />
              </SiteLink>
              <SiteLink className="text-link" href="/ingredients">
                Read the ingredients <Arrow />
              </SiteLink>
            </div>
          </section>
          <section className="drop-feature">
            <Drips className="section-drip drop-edge" />
            <figure>
              <img
                src={art("melt-1280")}
                alt="Glossy ribbons of melted chocolate"
                width="1280"
                height="854"
                loading="lazy"
              />
            </figure>
            <div className="drop-content">
              <p className="tag">The First Drop</p>
              <h2>
                <span className="film-line">
                  <span data-enter="down">The protein drop</span>
                </span>
                <span className="film-line">
                  <span data-enter="up">
                    <em>will text back.</em>
                  </span>
                </span>
              </h2>
              <p>
                Our first protein brownie batch is in the works. We’ll post the
                date when it’s confirmed. You can stop reading into the ellipsis.
              </p>
              <SiteLink href="/drops" className="action action-pink">
                Catch the Drop
              </SiteLink>
            </div>
          </section>
        </div>
      </div>
      <section className="club" id="boo-club">
        <Drips className="section-drip club-edge" />
        <div className="club-copy">
          <p className="tag">The Boo Club</p>
          <h2>
            <span className="film-line">
              <span data-enter="up">First dibs</span>
            </span>
            <span className="film-line">
              <em data-enter="down">on the protein drop.</em>
            </span>
          </h2>
          <p>
            Get first-batch and restock news from the protein brownie with
            boundary issues. Your inbox, however, has boundaries.
          </p>
          {hasCustomerForms ? (
            <Waitlist
              endpoint={formSubmitEndpoint}
              variant={forced ? undefined : variant.id}
              compact
            />
          ) : (
            <SiteLink href="/drops" className="action action-ink">
              See Upcoming Drops
            </SiteLink>
          )}
        </div>
        <figure className="club-boo">
          <ExpressiveBoo autoOnMobile />
          <figcaption>I bring snacks. I am snacks.</figcaption>
        </figure>
      </section>
      <BrownieRun />
    </HomeFilm>
  );
}
