import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";

export const DEFAULT_OG_IMAGE = "/branding/logo/GizMatch_Primary_Light_Exact.png";

/** Absolute URL for a site path. The home page has no trailing slash, to match the canonical. */
export function absoluteUrl(path: string): string {
  if (path === "/" || path === "") return SITE_URL;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Open Graph block for a page. Next.js replaces the whole openGraph object per page rather than
 * merging it, so every page sets this in full, including og:url and a fallback image.
 */
export function pageOpenGraph(input: {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  /** A page's own image, a site path. Falls back to the GizMatch logo. */
  image?: { url: string; alt: string };
}): NonNullable<Metadata["openGraph"]> {
  const image = input.image
    ? { url: input.image.url, alt: input.image.alt }
    : { url: DEFAULT_OG_IMAGE, width: 860, height: 255, alt: "GizMatch logo" };
  return {
    type: input.type ?? "website",
    siteName: "GizMatch",
    locale: "en_IN",
    title: input.title,
    description: input.description,
    url: absoluteUrl(input.path),
    images: [image],
  };
}
