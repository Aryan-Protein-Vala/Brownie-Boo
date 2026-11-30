import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Footer, Header, RouteTransition } from "../components/shell";
import { SmoothScroll } from "../components/smooth-scroll";
import { brandTagline } from "../lib/brand";
import { recipeTargetDescription } from "../lib/catalogue";
import "lenis/dist/lenis.css";
import "./style.css";
import "./brand.css";
import "./ink-controls.css";
import "./sketch-surfaces.css";
import "./commerce.css";
import "./nutrition.css";

export const metadata: Metadata = {
  title: {
    default: `Brownie Boo - ${brandTagline}`,
    template: "%s · Brownie Boo!",
  },
  description:
    `A protein brand that started with a fudgy brownie. ${recipeTargetDescription} Meet the three Boos.`,
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        <link
          rel="preload"
          href="/fonts/bricolage.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/instrument-italic.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <SmoothScroll />
        <RouteTransition>
          <Header />
          <main id="main" tabIndex={-1}>
            {children}
          </main>
          <Footer />
        </RouteTransition>
      </body>
    </html>
  );
}
