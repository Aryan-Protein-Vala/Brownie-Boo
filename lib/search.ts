import type { Metadata } from "next";

function readPublicOrigin(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.pathname === "/" && !url.search && !url.hash &&
        !url.username && !url.password && url.hostname.includes(".")) {
      return url.origin;
    }
  } catch {
    return undefined;
  }
}

const configuredOrigin = readPublicOrigin(process.env.BOO_PUBLIC_SITE_URL);
const deploymentEnv = process.env.VERCEL_ENV;

// Vercel branch previews inherit production variables in some setups.
export const publicOrigin =
  process.env.NODE_ENV === "production" &&
  (!deploymentEnv || deploymentEnv === "production")
    ? configuredOrigin
    : undefined;

export const publicInfoDescriptions = {
  "our-story": "Brownie Boo is an Indian protein brand that started with a fudgy chocolate brownie. Meet the three Boos and the idea that baked them.",
  ingredients: "Compare Brownie Boo’s recipe estimates for protein and energy, protein sources and known allergens for The Original Boo, Double Trouble and Boujee Boo.",
  drops: "Find Brownie Boo’s latest first-batch status, upcoming brownie drops and where to get release updates.",
  faq: "Find Brownie Boo answers about recipe protein estimates, pack weights, allergens and first-batch availability.",
} as const;

export function publicMetadata({
  path,
  title,
  description,
  image,
  publishedTime,
}: {
  path: string;
  title?: string;
  description: string;
  image?: string;
  publishedTime?: string;
}): Metadata {
  const url = publicOrigin ? new URL(path, publicOrigin) : undefined;
  const socialImage = publicOrigin && image ? new URL(image, publicOrigin) : undefined;
  const social = { title: title ?? "Brownie Boo!", description, url, images: socialImage && [socialImage] };

  return {
    ...(title && { title }),
    description,
    ...(url && { alternates: { canonical: url }, robots: { index: true, follow: true } }),
    openGraph: publishedTime
      ? { ...social, type: "article", publishedTime, authors: publicOrigin ? [new URL("/our-story", publicOrigin)] : undefined }
      : { ...social, type: "website" },
    twitter: { card: socialImage ? "summary_large_image" : "summary", title: social.title, description, images: social.images },
  };
}

export const organization = publicOrigin && {
  "@type": "Organization",
  "@id": `${publicOrigin}/#organization`,
  name: "Brownie Boo!",
  url: publicOrigin,
  sameAs: ["https://www.instagram.com/browniebooclub/"],
};
