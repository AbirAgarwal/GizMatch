import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

/**
 * Crawling is allowed everywhere. The noindex pages (/search, /compare, /wishlist) are not blocked
 * here on purpose: a disallowed URL is never fetched, so its noindex directive would never be seen.
 * There are no private, admin or API routes in this site.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/" }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
